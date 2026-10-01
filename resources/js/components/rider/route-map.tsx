import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useMemo } from 'react';
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import type { RiderTask } from './types';

/**
 * Route Overview: today's stops as numbered pins on OpenStreetMap, in the
 * order the rider will do them. Loaded on its own (React.lazy) so no other page
 * carries the map library.
 */

// Gapan City, Nueva Ecija — where the map opens when no stop has a pin yet.
const HOME: [number, number] = [15.3072, 120.9464];

const pin = (n: number, type: RiderTask['type'], done: boolean) =>
    L.divIcon({
        className: '',
        iconSize: [30, 30],
        iconAnchor: [15, 30],
        popupAnchor: [0, -28],
        html: `<div style="width:30px;height:30px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);display:flex;align-items:center;justify-content:center;
                 background:${done ? '#9ca3af' : type === 'delivery' ? '#2563eb' : '#7c3aed'};border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35)">
                 <span style="transform:rotate(45deg);color:#fff;font:600 12px/1 system-ui,sans-serif">${n}</span></div>`,
    });

function FitToStops({ points }: { points: [number, number][] }) {
    const map = useMap();
    useEffect(() => {
        if (points.length === 1) map.setView(points[0], 14);
        else if (points.length > 1) map.fitBounds(points, { padding: [30, 30] });
    }, [map, points]);
    return null;
}

export default function RouteMap({ stops, onSelect }: { stops: RiderTask[]; onSelect?: (task: RiderTask) => void }) {
    // Memoised so the map fits the stops once, not again on every re-render
    // (which would undo the rider's own panning).
    const pinned = useMemo(() => stops.filter((s) => s.lat !== null && s.lng !== null), [stops]);
    const points = useMemo(() => pinned.map((s) => [s.lat as number, s.lng as number] as [number, number]), [pinned]);

    return (
        <MapContainer center={HOME} zoom={11} scrollWheelZoom={false} className="h-full min-h-[220px] w-full rounded-lg" style={{ zIndex: 0 }}>
            <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            {pinned.map((s) => (
                <Marker
                    key={s.id}
                    position={[s.lat as number, s.lng as number]}
                    icon={pin(s.sequence ?? 0, s.type, s.status === 'completed')}
                    eventHandlers={{ click: () => onSelect?.(s) }}
                >
                    <Popup>
                        <strong>
                            {s.sequence}. {s.code}
                        </strong>
                        <br />
                        {s.recipient}
                        <br />
                        <span style={{ color: '#6b7280' }}>{s.address}</span>
                    </Popup>
                </Marker>
            ))}
            <FitToStops points={points} />
        </MapContainer>
    );
}
