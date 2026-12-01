import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Maximize2, Minimize2, Map, Layers } from 'lucide-react';

export function RouteLeafletMap({
  origin,
  waypoint,
  destination,
  routePolyline = [],
  stops = [],
  onSelectStop
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [tileStyle, setTileStyle] = useState('street'); // 'street' | 'satellite'

  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const tileGroupRef = useRef(null);
  const overlayLayerRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const map = L.map(containerRef.current, {
      center: [13.75, 100.5],
      zoom: 8,
      zoomControl: false,
      attributionControl: false
    });

    const tileGroup = L.layerGroup().addTo(map);
    const overlay = L.layerGroup().addTo(map);
    mapRef.current = map;
    tileGroupRef.current = tileGroup;
    overlayLayerRef.current = overlay;

    setTimeout(() => {
      try {
        map.invalidateSize();
      } catch {}
    }, 220);

    return () => {
      map.remove();
      mapRef.current = null;
      tileGroupRef.current = null;
      overlayLayerRef.current = null;
    };
  }, []);

  // Switch between Free Esri Street Map & Real Satellite Hybrid View (No API Key)
  useEffect(() => {
    const map = mapRef.current;
    const tileGroup = tileGroupRef.current;
    if (!map || !tileGroup) return;

    tileGroup.clearLayers();
    map.getContainer().classList.toggle('ev-map-satellite', tileStyle === 'satellite');

    if (tileStyle === 'satellite') {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        { maxNativeZoom: 18, maxZoom: 19 }
      ).addTo(tileGroup);
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
        { maxNativeZoom: 18, maxZoom: 19, opacity: 0.85 }
      ).addTo(tileGroup);
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        { maxNativeZoom: 18, maxZoom: 19, opacity: 0.9 }
      ).addTo(tileGroup);
    } else {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
        { maxNativeZoom: 18, maxZoom: 19 }
      ).addTo(tileGroup);
    }
  }, [tileStyle]);

  // Refresh map size when expanded/collapsed
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    setTimeout(() => {
      try {
        map.invalidateSize();
      } catch {}
    }, 220);
  }, [isExpanded]);

  // Draw OSRM Real Route Polyline + Origin/Waypoint/Destination + Charging Stop Markers
  useEffect(() => {
    const map = mapRef.current;
    const layer = overlayLayerRef.current;
    if (!map || !layer || !origin?.lat || !destination?.lat) return;

    layer.clearLayers();
    const boundsPoints = [
      [origin.lat, origin.lng],
      [destination.lat, destination.lng]
    ];

    if (waypoint?.lat && waypoint?.lng) {
      boundsPoints.push([waypoint.lat, waypoint.lng]);
    }

    // Draw Real Highway Polyline (or dashed fallback while loading)
    if (Array.isArray(routePolyline) && routePolyline.length >= 2) {
      L.polyline(routePolyline, {
        color: '#064e3b',
        weight: 8,
        opacity: 0.45,
        lineJoin: 'round'
      }).addTo(layer);

      L.polyline(routePolyline, {
        color: '#10b981',
        weight: 4.5,
        opacity: 0.95,
        lineJoin: 'round'
      }).addTo(layer);

      // Add sampled polyline points to bounds
      const step = Math.max(1, Math.floor(routePolyline.length / 20));
      for (let i = 0; i < routePolyline.length; i += step) {
        boundsPoints.push(routePolyline[i]);
      }
    } else {
      const fallbackPath =
        waypoint?.lat && waypoint?.lng
          ? [
              [origin.lat, origin.lng],
              [waypoint.lat, waypoint.lng],
              [destination.lat, destination.lng]
            ]
          : [
              [origin.lat, origin.lng],
              [destination.lat, destination.lng]
            ];
      L.polyline(fallbackPath, {
        color: '#10b981',
        weight: 3.5,
        dashArray: '8 8',
        opacity: 0.8
      }).addTo(layer);
    }

    const makePill = (text, bg, textColor, border) =>
      L.divIcon({
        className: 'ev-station-pin',
        html: `<div style="padding:3px 8px;border-radius:9999px;background:${bg};color:${textColor};border:2px solid ${border};font-size:10px;font-weight:800;white-space:nowrap;box-shadow:0 3px 10px rgba(0,0,0,0.45);">${text}</div>`,
        iconSize: [74, 24],
        iconAnchor: [37, 12]
      });

    // Origin Marker
    L.marker([origin.lat, origin.lng], {
      icon: makePill('ต้นทาง', '#10b981', '#020617', '#d1fae5'),
      zIndexOffset: 900
    }).addTo(layer);

    // Waypoint Marker
    if (waypoint?.lat && waypoint?.lng) {
      L.marker([waypoint.lat, waypoint.lng], {
        icon: makePill('จุดแวะ', '#06b6d4', '#020617', '#cffafe'),
        zIndexOffset: 850
      }).addTo(layer);
    }

    // Destination Marker
    L.marker([destination.lat, destination.lng], {
      icon: makePill('ปลายทาง', '#f59e0b', '#020617', '#fef3c7'),
      zIndexOffset: 900
    }).addTo(layer);

    // Recommended Charging Stops Along Route
    stops.forEach((st) => {
      const sLat = st.coordinates?.lat;
      const sLng = st.coordinates?.lng;
      if (sLat == null || sLng == null) return;
      boundsPoints.push([sLat, sLng]);

      const marker = L.marker([sLat, sLng], {
        icon: makePill(
          `${st.powerKw || 120}kW`,
          st.isRecommended ? '#34d399' : '#1e293b',
          st.isRecommended ? '#020617' : '#e2e8f0',
          st.isRecommended ? '#ffffff' : '#64748b'
        ),
        zIndexOffset: st.isRecommended ? 950 : 600
      });

      marker.on('click', () => {
        if (onSelectStop) onSelectStop(st);
      });
      marker.addTo(layer);
    });

    try {
      map.fitBounds(L.latLngBounds(boundsPoints), { padding: [28, 28], maxZoom: 13 });
    } catch {}
  }, [origin, waypoint, destination, routePolyline, stops, onSelectStop]);

  return (
    <div className="rounded-3xl bg-[#121826] border border-emerald-500/40 overflow-hidden shadow-lg">
      <div className="px-3.5 py-2 border-b border-slate-800/90 flex items-center justify-between text-xs">
        <span className="font-extrabold text-white flex items-center gap-1.5">
          <Map size={14} className="text-emerald-400" />
          <span>แผนที่เส้นทางถนนจริง ({routePolyline.length > 0 ? 'OSRM' : 'กำลังวาดเส้นทาง...'})</span>
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTileStyle((prev) => (prev === 'street' ? 'satellite' : 'street'))}
            className={`px-2 py-1 rounded-lg border text-[10px] font-extrabold flex items-center gap-1 transition active:scale-95 ${
              tileStyle === 'satellite'
                ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-cyan-300'
            }`}
          >
            <Layers size={11} />
            <span>{tileStyle === 'satellite' ? 'แผนที่ถนน' : 'ดาวเทียม'}</span>
          </button>
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-emerald-300 text-[10px] font-bold flex items-center gap-1"
          >
            {isExpanded ? <Minimize2 size={11} /> : <Maximize2 size={11} />}
            <span>{isExpanded ? 'ย่อแผนที่' : 'ขยายใหญ่'}</span>
          </button>
        </div>
      </div>

      <div
        className={`relative w-full transition-all duration-300 ${
          isExpanded ? 'h-[360px] sm:h-[420px]' : 'h-[220px] sm:h-[260px]'
        }`}
      >
        <div ref={containerRef} className="w-full h-full z-10" />
        <div className="absolute bottom-2 left-2 right-2 z-[400] pointer-events-none flex items-center justify-between px-2.5 py-1 rounded-xl bg-slate-950/80 border border-slate-800/80 text-[10px] text-slate-200">
          <span>แตะที่หมุด kW บนเส้นทางเพื่อดูสถานะหัวชาร์จ</span>
          <span className="text-emerald-400 font-bold">เส้นเขียว = ถนนจริง</span>
        </div>
      </div>
    </div>
  );
}
