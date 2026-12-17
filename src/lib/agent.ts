// Chat assistant: understands what the user wants, searches our own place data,
// then asks the model to choose the 5 best matches and say why.
//
// The model never invents places: it only chooses among candidates from the
// database, and every fact shown on a card (distance, type, dish status,
// price) comes from the database, not from the model.

import "server-only";
import { config } from "./config";
import { distanceKm, formatDistance, type LatLng } from "./geo";
import { listCategories, searchFoods, findRestaurants, searchRestaurantsByText, PLACE_TYPES, type RestaurantResult } from "./queries";
import { chatJson, type LlmMessage } from "./deepseek";
import { CHAT_LIMITS, cleanIntent, cleanPicks, type ChatTurn, type Intent } from "./chat";
import type { LinkStatus } from "./verification";

export const PLACE_TYPE_VI: Record<string, string> = {
  restaurant: "Nhà hàng",
  fast_food: "Đồ ăn nhanh",
  cafe: "Quán cà phê",
  food_court: "Khu ẩm thực",
  ice_cream: "Kem",
  bar: "Bar",
  pub: "Pub",
};

const MATCH_VI: Record<LinkStatus, string> = {
  verified: "Đã xác minh có món",
  unverified: "Có thể có món (chưa xác minh)",
  expired: "Có thể có món (xác minh đã cũ)",
  rejected: "",
};

export type ChatPlace = {
  id: number;
  rank: number;
  name: string;
  address: string | null;
  lat: number;
  lng: number;
  distance: string;
  type: string | null;
  cuisine: string | null;
  openingHours: string | null;
  foods: string[];
  matchStatus: LinkStatus | null;
  matchLabel: string | null;
  price: string | null;
  reason: string;
};

export type ChatAnswer = { message: string; places: ChatPlace[] };

type Candidate = RestaurantResult & { foods: Set<string>; bestStatus: LinkStatus | null; price: string | null };

const STATUS_ORDER: Record<LinkStatus, number> = { verified: 0, expired: 1, unverified: 2, rejected: 3 };

function nowInHanoi(): string {
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    weekday: "long",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date());
}

function conversation(messages: ChatTurn[]): LlmMessage[] {
  return messages.map((m) => ({ role: m.role, content: m.content }));
}

// ---------------------------------------------------------------------------
// Step 1: understand the wish

async function understand(messages: ChatTurn[]): Promise<Intent> {
  const foods = searchFoods();
  const categories = listCategories();
  const system = `Bạn là trợ lý tìm chỗ ăn uống ở ${config.launchArea.name}. Dữ liệu chỉ có quán trong khu vực này.
Nhiệm vụ: đọc cuộc trò chuyện và rút ra người dùng đang muốn tìm gì ở tin nhắn mới nhất (có tính đến các tin trước, ví dụ "gần hơn", "rẻ hơn", "đổi sang cà phê").

Danh sách món (chỉ dùng đúng tên này):
${foods.map((f) => `- ${f.name} [${f.categorySlug}]`).join("\n")}

Nhóm món (slug): ${categories.map((c) => `${c.slug} (${c.name})`).join(", ")}
Loại quán: ${Object.keys(PLACE_TYPES).join(", ")}

Trả về JSON đúng dạng:
{
  "search": true,            // false nếu chỉ chào hỏi, câu hỏi không liên quan ăn uống, hoặc quá mơ hồ cần hỏi lại
  "reply": "",               // khi search=false: câu trả lời ngắn, thân thiện, bằng ngôn ngữ người dùng; gợi ý họ nói món/không khí/khoảng cách mong muốn
  "foods": [],               // tên món trong danh sách khớp mong muốn (tối đa 6). Ví dụ "món nước" -> các món phở, bún
  "categories": [],          // slug nhóm món nếu người dùng nói chung chung
  "place_types": [],         // ví dụ "cafe" khi muốn ngồi cà phê
  "keywords": [],            // từ khóa để tìm trong tên quán khi món không có trong danh sách (ví dụ "lẩu", "pizza", "chay")
  "max_distance_km": null,   // số km nếu người dùng nói khoảng cách ("gần", "đi bộ" ~ 1)
  "summary": ""              // tóm tắt mong muốn trong một câu
}`;
  const raw = await chatJson<unknown>([{ role: "system", content: system }, ...conversation(messages)], { maxTokens: 600 });
  return cleanIntent(raw, {
    foods: foods.map((f) => f.name),
    categories: categories.map((c) => c.slug),
    placeTypes: Object.keys(PLACE_TYPES),
  });
}

// ---------------------------------------------------------------------------
// Step 2: search our data

function collect(intent: Intent, center: LatLng, radiusKm: number): Candidate[] {
  const byId = new Map<number, Candidate>();
  const add = (results: RestaurantResult[]) => {
    for (const r of results.slice(0, 40)) {
      const c = byId.get(r.id) ?? { ...r, foods: new Set<string>(), bestStatus: null, price: null };
      if (r.match) {
        r.match.foods.forEach((f) => c.foods.add(f));
        if (!c.bestStatus || STATUS_ORDER[r.match.status] < STATUS_ORDER[c.bestStatus]) c.bestStatus = r.match.status;
        if (!c.price && r.match.price) c.price = r.match.price.label + (r.match.price.estimated ? " (ước tính)" : "");
      }
      byId.set(r.id, c);
    }
  };
  const types = intent.placeTypes.length ? intent.placeTypes : [undefined];
  const foodSlugs = intent.foods.map((name) => searchFoods({ q: name }).find((f) => f.name === name)?.slug).filter(Boolean) as string[];

  for (const type of types) {
    for (const foodSlug of foodSlugs) add(findRestaurants({ center, radiusKm, foodSlug, type }).results);
    for (const categorySlug of intent.categories) add(findRestaurants({ center, radiusKm, categorySlug, type }).results);
  }
  for (const k of intent.keywords) {
    add(searchRestaurantsByText(k, center, radiusKm).filter((r) => !intent.placeTypes.length || intent.placeTypes.includes(r.amenity ?? "")));
  }
  const nothingSpecific = !foodSlugs.length && !intent.categories.length && !intent.keywords.length;
  if (nothingSpecific) {
    for (const type of types) add(findRestaurants({ center, radiusKm, type, sort: "distance" }).results);
  }

  return [...byId.values()]
    .sort(
      (a, b) =>
        b.foods.size - a.foods.size ||
        (a.bestStatus ? STATUS_ORDER[a.bestStatus] : 9) - (b.bestStatus ? STATUS_ORDER[b.bestStatus] : 9) ||
        a.distanceKm - b.distanceKm,
    )
    .slice(0, CHAT_LIMITS.maxCandidates);
}

function findCandidates(intent: Intent, center: LatLng): Candidate[] {
  const radius = intent.maxDistanceKm ?? config.search.defaultRadiusKm;
  const first = collect(intent, center, radius);
  if (first.length >= 3 || radius >= config.search.maxRadiusKm) return first;
  // Too few nearby: look farther before giving up.
  return collect(intent, center, config.search.maxRadiusKm);
}

// ---------------------------------------------------------------------------
// Step 3: choose the best 5 and explain

async function choose(messages: ChatTurn[], intent: Intent, candidates: Candidate[]) {
  const lines = candidates.map((c) =>
    JSON.stringify({
      id: c.id,
      name: c.name,
      type: c.amenity,
      cuisine: c.cuisine,
      distance_km: Number(c.distanceKm.toFixed(2)),
      opening_hours: c.openingHours,
      dishes: [...c.foods],
      dish_status: c.bestStatus,
      price: c.price,
    }),
  );
  const system = `Bạn là trợ lý tìm chỗ ăn uống ở ${config.launchArea.name}. Bây giờ là ${nowInHanoi()} (giờ Hà Nội).
Mong muốn của người dùng: ${intent.summary || "(xem cuộc trò chuyện)"}

Danh sách quán ứng viên (mỗi dòng một quán, lấy từ cơ sở dữ liệu):
${lines.join("\n")}

Chọn đúng ${Math.min(CHAT_LIMITS.maxPicks, candidates.length)} quán phù hợp nhất, xếp từ hợp nhất xuống, mỗi quán đều có lý do. Quy tắc:
- Chỉ dùng id có trong danh sách. Không bịa quán, không bịa thông tin.
- Lý do chỉ dựa trên dữ liệu ở trên (món, khoảng cách, loại quán, giờ mở cửa, giá). Không nói về đánh giá, độ ngon, không gian nếu dữ liệu không có.
- dish_status "verified" là chắc chắn có món; "unverified" hoặc "expired" thì phải nói "có thể có".
- Giờ mở cửa: chỉ nhắc lại đúng chuỗi opening_hours nếu có ích, không tự kết luận quán đang mở hay đóng. Không bỏ quán chỉ vì giờ.
- Viết bằng ngôn ngữ người dùng đang dùng, giọng thân thiện, ngắn gọn.

Trả về JSON:
{
  "message": "1-2 câu giới thiệu kết quả; nếu không quán nào thật sự hợp thì nói thẳng",
  "picks": [{ "id": 123, "reason": "lý do ngắn, tối đa 25 từ" }]
}`;
  const raw = await chatJson<{ message?: unknown; picks?: unknown }>(
    [{ role: "system", content: system }, ...conversation(messages)],
    { maxTokens: 900 },
  );
  return {
    message: typeof raw.message === "string" ? raw.message.trim().slice(0, 600) : "",
    picks: cleanPicks(raw.picks, candidates.map((c) => c.id)),
  };
}

// ---------------------------------------------------------------------------

export async function answerChat(messages: ChatTurn[], center: LatLng): Promise<ChatAnswer> {
  const intent = await understand(messages);
  if (!intent.search) {
    return {
      message: intent.reply || "Bạn muốn ăn gì, hay muốn ngồi ở đâu? Ví dụ: “phở bò gần Hồ Gươm” hoặc “quán cà phê yên tĩnh”.",
      places: [],
    };
  }

  const candidates = findCandidates(intent, center);
  if (candidates.length === 0) {
    return {
      message: `Mình chưa tìm thấy quán nào khớp trong dữ liệu ${config.launchArea.name}. Bạn thử mô tả khác đi, ví dụ một món cụ thể hoặc nới rộng khoảng cách nhé.`,
      places: [],
    };
  }

  const { message, picks } = await choose(messages, intent, candidates);
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const places: ChatPlace[] = picks.map((p, i) => {
    const c = byId.get(p.id)!;
    return {
      id: c.id,
      rank: i + 1,
      name: c.name,
      address: c.address,
      lat: c.lat,
      lng: c.lng,
      distance: formatDistance(distanceKm(center, c)),
      type: c.amenity ? (PLACE_TYPE_VI[c.amenity] ?? c.amenity) : null,
      cuisine: c.cuisine,
      openingHours: c.openingHours,
      foods: [...c.foods],
      matchStatus: c.bestStatus,
      matchLabel: c.bestStatus ? MATCH_VI[c.bestStatus] : null,
      price: c.price,
      reason: p.reason,
    };
  });
  return { message: message || `Đây là ${places.length} gợi ý cho bạn:`, places };
}
