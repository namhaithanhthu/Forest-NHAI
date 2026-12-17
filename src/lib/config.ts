// Configurable product defaults (BUSINESS_RULES.md section 17).
// Keep these values out of UI components (BR rule 19.5).

export const config = {
  launchArea: {
    name: "Hoàn Kiếm, Hà Nội",
    // Hoàn Kiếm Lake, used as the default location when the user does not share theirs.
    center: { lat: 21.0287, lng: 105.8524 },
    // Users farther than this from the center are told that coverage is limited (BR-063).
    coverageRadiusKm: 2.5,
  },
  search: {
    defaultRadiusKm: 3, // BR-004
    maxRadiusKm: 10,
    radiusOptionsKm: [0.5, 1, 2, 3, 5, 10],
    resultLimit: 200,
  },
  verification: {
    expiryDays: 90, // BR-017
  },
  prices: {
    freshnessDays: 90, // BR-023
    currency: "VND", // BR-019
  },
  random: {
    recentHistorySize: 8, // BR-033
  },
  // BR-025 initial recommendation weights (must total 100).
  recommendationWeights: {
    distance: 35,
    rating: 25,
    budget: 20,
    preference: 10,
    searchContext: 10,
  },
  admin: {
    sessionHours: 12,
  },
  // Launch readiness (BR-063): the launch area is ready when every launch food
  // has at least this many verified restaurants.
  coverage: {
    minVerifiedRestaurants: 3,
    // The most common foods in the catalog. Names must match the foods table.
    launchFoods: [
      "Phở bò",
      "Phở gà",
      "Bún chả",
      "Bún riêu",
      "Bún đậu mắm tôm",
      "Bún thang",
      "Bánh mì",
      "Bánh cuốn",
      "Nem rán",
      "Phở cuốn",
      "Gỏi cuốn",
      "Bánh tôm",
      "Chả cá",
      "Xôi",
      "Cà phê trứng",
    ],
  },
  // Areas a local specialty can be associated with (BR-047).
  specialties: {
    areas: ["Hà Nội", "Hoàn Kiếm"],
  },
} as const;

export type RecommendationFactor = keyof typeof config.recommendationWeights;
