"use client";

// Leaflet map with OpenStreetMap tiles. Loaded only in the browser.
// Uses circle markers so no marker image assets are needed.

import { useEffect, useRef } from "react";
import L from "leaflet";

export type MapMarker = {
  id: number;
  lat: number;
  lng: number;
  title: string;
  subtitle?: string;
  tone?: "verified" | "maybe" | "plain";
  href?: string;
};

type Props = {
  center: { lat: number; lng: number };
  userPoint?: { lat: number; lng: number; label: string } | null;
  markers: MapMarker[];
  selectedId?: number | null;
  onSelect?: (id: number) => void;
  onMapClick?: (p: { lat: number; lng: number }) => void;
  radiusKm?: number;
  zoom?: number;
  className?: string;
  ariaLabel?: string;
};

const TONE: Record<NonNullable<MapMarker["tone"]>, string> = {
  verified: "#15803d",
  maybe: "#d97706",
  plain: "#2563eb",
};

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export default function MapView({
  center,
  userPoint,
  markers,
  selectedId,
  onSelect,
  onMapClick,
  radiusKm,
  zoom = 15,
  className = "map-box",
  ariaLabel = "Map",
}: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const markerRefs = useRef(new Map<number, L.CircleMarker>());
  const clickRef = useRef(onMapClick);
  const selectRef = useRef(onSelect);
  clickRef.current = onMapClick;
  selectRef.current = onSelect;

  // Create map once.
  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { zoomControl: true, scrollWheelZoom: true }).setView([center.lat, center.lng], zoom);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(m);
    m.on("click", (e: L.LeafletMouseEvent) => clickRef.current?.({ lat: e.latlng.lat, lng: e.latlng.lng }));
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recenter when the search center changes.
  useEffect(() => {
    map.current?.setView([center.lat, center.lng], map.current.getZoom());
  }, [center.lat, center.lng]);

  // Draw markers.
  useEffect(() => {
    const g = layer.current;
    if (!g) return;
    g.clearLayers();
    markerRefs.current.clear();
    if (radiusKm) {
      L.circle([center.lat, center.lng], {
        radius: radiusKm * 1000,
        color: "#7e22ce",
        weight: 1,
        fillOpacity: 0.04,
        interactive: false,
      }).addTo(g);
    }
    if (userPoint) {
      L.circleMarker([userPoint.lat, userPoint.lng], {
        radius: 8,
        color: "#fff",
        weight: 3,
        fillColor: "#7e22ce",
        fillOpacity: 1,
      })
        .bindTooltip(escapeHtml(userPoint.label))
        .addTo(g);
    }
    for (const mk of markers) {
      const color = TONE[mk.tone ?? "plain"];
      const cm = L.circleMarker([mk.lat, mk.lng], {
        radius: 7,
        color: "#fff",
        weight: 2,
        fillColor: color,
        fillOpacity: 0.95,
      });
      const link = mk.href ? `<br/><a href="${escapeHtml(mk.href)}">View details</a>` : "";
      cm.bindPopup(
        `<div class="map-popup"><strong>${escapeHtml(mk.title)}</strong>${mk.subtitle ? `<span>${escapeHtml(mk.subtitle)}</span>` : ""}${link}</div>`,
      );
      cm.on("click", () => selectRef.current?.(mk.id));
      cm.addTo(g);
      markerRefs.current.set(mk.id, cm);
    }
  }, [markers, userPoint, radiusKm, center.lat, center.lng]);

  // Highlight the selected marker.
  useEffect(() => {
    for (const [id, cm] of markerRefs.current) {
      const sel = id === selectedId;
      cm.setStyle({ radius: sel ? 11 : 7, weight: sel ? 3 : 2 } as L.CircleMarkerOptions);
      if (sel) {
        cm.bringToFront();
        cm.openPopup();
        map.current?.panTo(cm.getLatLng());
      }
    }
  }, [selectedId, markers]);

  return <div ref={el} className={className} role="region" aria-label={ariaLabel} />;
}
