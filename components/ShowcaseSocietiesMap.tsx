import React, { useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { GestureHandling } from 'leaflet-gesture-handling';
import 'leaflet-gesture-handling/dist/leaflet-gesture-handling.css';

// Register GestureHandling once safely
if (!(L.Map.prototype as any)._clayGestureHooked) {
  L.Map.addInitHook('addHandler', 'gestureHandling', GestureHandling);
  (L.Map.prototype as any)._clayGestureHooked = true;
}

const orangeClubIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-orange.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

function MapResizer({ depsKey }: { depsKey: string }) {
  const map = useMap();
  useEffect(() => {
    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 120);
    return () => clearTimeout(timer);
  }, [map, depsKey]);
  return null;
}

function GestureHandler() {
  const map = useMap();
  useEffect(() => {
    const gh = (map as any).gestureHandling;
    if (gh && typeof gh.enable === 'function') {
      gh.enable();
      return () => {
        if (typeof gh.disable === 'function') gh.disable();
      };
    }
    return undefined;
  }, [map]);
  return null;
}

export interface ShowcaseMapSociety {
  id?: number | string;
  name: string;
  code?: string;
  city?: string;
  regionLabel?: string;
  lat?: number | string | null;
  lng?: number | string | null;
  navUrl?: string | null;
}

interface ShowcaseSocietiesMapProps {
  societies: ShowcaseMapSociety[];
  isIt: boolean;
  isLight: boolean;
  isMobilePreview?: boolean;
  onSelectClub: (soc: ShowcaseMapSociety) => void;
}

export const ShowcaseSocietiesMap: React.FC<ShowcaseSocietiesMapProps> = ({
  societies,
  isIt,
  isLight,
  isMobilePreview = false,
  onSelectClub,
}) => {
  const mappableSocieties = useMemo(() => {
    return societies
      .map((s) => {
        const lat = parseFloat(String(s.lat ?? ''));
        const lng = parseFloat(String(s.lng ?? ''));
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
          return null;
        }
        return { ...s, parsedLat: lat, parsedLng: lng };
      })
      .filter((s): s is ShowcaseMapSociety & { parsedLat: number; parsedLng: number } => Boolean(s));
  }, [societies]);

  const unmappedCount = societies.length - mappableSocieties.length;

  return (
    <div
      className={`rounded-2xl overflow-hidden border relative z-0 ${
        isLight ? 'border-neutral-200 bg-[#ffffff]' : 'border-neutral-800 bg-neutral-900'
      }`}
    >
      <div className={isMobilePreview ? 'h-[430px] w-full' : 'h-[520px] sm:h-[600px] w-full'}>
        <MapContainer
          center={[42.2, 12.6]}
          zoom={6}
          style={{ height: '100%', width: '100%' }}
          className="z-0"
        >
          <MapResizer depsKey={`${societies.length}-${isMobilePreview}`} />
          <GestureHandler />
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          {mappableSocieties.map((soc) => (
            <Marker
              key={String(soc.id || soc.name)}
              position={[soc.parsedLat, soc.parsedLng]}
              icon={orangeClubIcon}
            >
              <Popup className="custom-popup">
                <div className="p-3 text-center space-y-2 min-w-[190px]">
                  <div>
                    <div className="font-bold text-xs leading-snug">
                      {soc.name}
                      {soc.code ? ` (${soc.code})` : ''}
                    </div>
                    {(soc.city || soc.regionLabel) && (
                      <div className="text-[11px] opacity-75 mt-0.5">
                        {[soc.city, soc.regionLabel].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectClub(soc);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-orange-600 text-[#ffffff] text-[11px] font-bold"
                    >
                      {isIt ? 'Scheda campo' : 'Club info'}
                    </button>
                    {soc.navUrl && (
                      <a
                        href={soc.navUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="px-2.5 py-1.5 rounded-lg border border-blue-500/40 text-blue-500 text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        <i className="fas fa-directions"></i>
                        <span>{isIt ? 'Naviga' : 'Navigate'}</span>
                      </a>
                    )}
                  </div>
                </div>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      </div>

      <div
        className={`px-4 py-2.5 border-t text-xs flex flex-wrap items-center justify-between gap-2 ${
          isLight
            ? 'bg-neutral-50 border-neutral-200 text-neutral-600'
            : 'bg-neutral-950 border-neutral-800 text-neutral-400'
        }`}
      >
        <span>
          <i className="fas fa-map-pin text-orange-600 mr-1.5"></i>
          {isIt
            ? `${mappableSocieties.length} campi visualizzati su mappa`
            : `${mappableSocieties.length} clubs pinned on map`}
        </span>
        {unmappedCount > 0 && (
          <span>
            {isIt
              ? `${unmappedCount} senza coordinate GPS (visibili in Elenco)`
              : `${unmappedCount} without GPS coordinates (available in List)`}
          </span>
        )}
      </div>
    </div>
  );
};

export default ShowcaseSocietiesMap;
