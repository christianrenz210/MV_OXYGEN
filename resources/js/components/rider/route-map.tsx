import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useMemo, useState } from 'react';
import { CircleMarker, MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from 'react-leaflet';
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

/**
 * The direction line: once a trip is started, the road route from where the
 * rider is (the phone's location) to the customer's pin, redrawn as they move.
 * Routes come from OpenStreetMap's public OSRM server; when it cannot be
 * reached the line is drawn straight.
 */
function DirectionLine({ to }: { to: [number, number] }) {
    const map = useMap();
    const [here, setHere] = useState<[number, number] | null>(null);
    const [route, setRoute] = useState<[number, number][] | null>(null);

    useEffect(() => {
        if (!('geolocation' in navigator)) return;
        const id = navigator.geolocation.watchPosition(
            (p) => setHere([p.coords.latitude, p.coords.longitude]),
            () => setHere(null),
            { enableHighAccuracy: true, maximumAge: 15_000, timeout: 20_000 },
        );
        return () => navigator.geolocation.clearWatch(id);
    }, []);

    // Re-route when the rider has moved about 100 m, not on every GPS tick.
    const from = here ? `${here[0].toFixed(3)},${here[1].toFixed(3)}` : null;
    useEffect(() => {
        if (!here) return;
        const ctrl = new AbortController();
        fetch(`https://router.project-osrm.org/route/v1/driving/${here[1]},${here[0]};${to[1]},${to[0]}?overview=full&geometries=geojson`, { signal: ctrl.signal })
            .then((r) => (r.ok ? r.json() : Promise.reject()))
            .then((j) => {
                const coords: [number, number][] | undefined = j?.routes?.[0]?.geometry?.coordinates?.map((c: [number, number]) => [c[1], c[0]]);
                setRoute(coords && coords.length > 1 ? coords : null);
            })
            .catch(() => setRoute(null));
        return () => ctrl.abort();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [from, to[0], to[1]]);

    useEffect(() => {
        if (here) map.fitBounds([here, to], { padding: [40, 40] });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [from === null]);

    if (!here) return null;
    return (
        <>
            <Polyline positions={route ?? [here, to]} pathOptions={{ color: '#2563eb', weight: 5, opacity: 0.85, dashArray: route ? undefined : '8 8' }} />
            <CircleMarker center={here} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }}>
                <Popup>You are here</Popup>
            </CircleMarker>
        </>
    );
}

export default function RouteMap({ stops, onSelect, routeTo }: { stops: RiderTask[]; onSelect?: (task: RiderTask) => void; routeTo?: RiderTask | null }) {
    // Memoised so the map fits the stops once, not again on every re-render
    // (which would undo the rider's own panning).
    const pinned = useMemo(() => stops.filter((s) => s.lat !== null && s.lng !== null), [stops]);
    const points = useMemo(() => pinned.map((s) => [s.lat as number, s.lng as number] as [number, number]), [pinned]);
    // The line goes to the stop asked for, else to the trip in progress.
    const active = (routeTo && routeTo.lat !== null && routeTo.lng !== null ? routeTo : null) ?? pinned.find((s) => s.status === 'in_progress') ?? null;

    return (
        <MapContainer center={HOME} zoom={11} scrollWheelZoom className="h-full min-h-[220px] w-full rounded-lg" style={{ zIndex: 0 }}>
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
            {/* The chosen stop, or the trip in progress, gets the line to its customer. */}
            {active && <DirectionLine key={active.id} to={[active.lat as number, active.lng as number]} />}
        </MapContainer>
    );
}
