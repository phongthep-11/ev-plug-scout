import React from 'react';
import {
  Navigation,
  Zap,
  MapPin,
  CheckCircle2,
  CalendarCheck,
  ExternalLink,
  Radio
} from 'lucide-react';
import {
  getStationAccessInfo,
  STATION_QUICK_TAGS,
  estimateStationFreeChance,
  getProviderAppLink,
  estimateChargeMinutes
} from '../utils/stationStatus';

export function StationCard({ station, quickTagIds = [], crowdVersion = 0, onSelect, onNavigate }) {
  void crowdVersion;
  const access = getStationAccessInfo(station);
  const honest = estimateStationFreeChance(station);
  const appLink = getProviderAppLink(station.provider, station.providerAppUrl);
  const shortAppLabel = appLink.appName
    .replace('EV Station ', '')
    .replace(' Super Charge', '')
    .replace(' Asia', '')
    .replace(' Thailand', '')
    .split(' / ')[0];

  const activeTags =
    Array.isArray(quickTagIds) && quickTagIds.length > 0
      ? STATION_QUICK_TAGS.filter((t) => quickTagIds.includes(t.id))
      : [];

  const estChargeMin = estimateChargeMinutes(station.powerKw || 120, 33.5, 130);

  const isLiveVerified = Boolean(honest.liveReport);
  const statusDotClass =
    honest.tier === 'live_free' || honest.tier === 'high'
      ? 'bg-emerald-400 shadow-[0_0_8px_#34d399] animate-pulse'
      : honest.tier === 'live_full' || honest.tier === 'live_broken'
      ? 'bg-rose-400'
      : honest.tier === 'medium'
      ? 'bg-cyan-400'
      : 'bg-amber-400';

  const statusTextClass =
    honest.tier === 'live_free' || honest.tier === 'high'
      ? 'text-emerald-300'
      : honest.tier === 'live_full' || honest.tier === 'live_broken'
      ? 'text-rose-300'
      : honest.tier === 'medium'
      ? 'text-cyan-300'
      : 'text-amber-300';

  return (
    <div
      onClick={() => onSelect(station)}
      className={`rounded-3xl p-4 transition-all duration-200 cursor-pointer space-y-3 animate-fade-in ${
        station.isNextOnRoute
          ? 'bg-gradient-to-br from-[#122036] to-[#0b1322] border-2 border-emerald-500/65 shadow-lg'
          : 'bg-[#121826] border border-slate-800/90 hover:border-slate-700 shadow-md'
      }`}
    >
      {/* Row 1: Brand Pill + Distance */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-lg text-[10px] font-extrabold uppercase border whitespace-nowrap ${
                station.providerTheme?.bg || 'bg-teal-950/70'
              } ${station.providerTheme?.text || 'text-emerald-300'} ${
                station.providerTheme?.border || 'border-emerald-600/40'
              }`}
            >
              {station.provider}
            </span>
            {station.province && (
              <span className="text-[11px] text-slate-400 font-medium flex items-center gap-0.5 truncate">
                <MapPin size={10} className="text-slate-500 flex-shrink-0" />
                <span>{station.province}</span>
              </span>
            )}
          </div>
          <h3 className="text-white font-extrabold text-[15px] leading-snug line-clamp-2">
            {station.name}
          </h3>
        </div>

        <div className="text-right flex-shrink-0 pl-1">
          <div className="text-emerald-400 font-extrabold text-lg font-mono leading-none">
            {station.distanceKm != null ? `${station.distanceKm}` : '--'}
            <span className="text-[11px] text-slate-400 font-sans font-bold ml-0.5">กม.</span>
          </div>
          <div className="text-[10px] text-slate-400 mt-1 whitespace-nowrap">
            {station.travelTime || 'ตามถนนจริง'}
          </div>
        </div>
      </div>

      {/* Row 2: Honest Occupancy / Live Crowdsource Status & Pricing Strip */}
      <div className="p-3 rounded-2xl bg-slate-950/85 border border-slate-800/80 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {isLiveVerified ? (
              <Radio size={13} className="text-emerald-400 animate-pulse flex-shrink-0" />
            ) : (
              <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${statusDotClass}`} />
            )}
            <span className={`font-extrabold text-xs truncate ${statusTextClass}`}>
              {honest.badgeText}
            </span>
          </div>

          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[11px] font-extrabold font-mono whitespace-nowrap flex-shrink-0">
            <Zap size={11} className="fill-amber-400 text-amber-400" />
            <span>{station.powerKw || 120} kW ({station.totalPlugs || 2} หัว)</span>
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px] pt-1.5 border-t border-slate-800/70">
          <span
            className={`font-bold flex items-center gap-1 truncate ${
              access.isPureWalkIn ? 'text-emerald-400' : 'text-cyan-300'
            }`}
          >
            {access.isPureWalkIn ? (
              <CheckCircle2 size={12} className="flex-shrink-0" />
            ) : (
              <CalendarCheck size={12} className="flex-shrink-0" />
            )}
            <span className="truncate">
              {access.isPureWalkIn ? 'ไม่ต้องจอง (Walk-in)' : 'เข้าได้เลย / จองคิวได้'}
            </span>
          </span>

          <span className="text-slate-300 font-semibold whitespace-nowrap flex-shrink-0">
            <b className="text-white font-mono">{access.currentRateBaht.toFixed(2)} บ.</b>
            <span className="text-slate-500 mx-1">•</span>
            <span className="text-emerald-400">~{estChargeMin} น. ({access.estCost30To80Baht} บ.)</span>
          </span>
        </div>

        {activeTags.length > 0 && (
          <div className="flex flex-wrap gap-1 pt-1.5 border-t border-slate-800/70">
            {activeTags.map((tag) => (
              <span
                key={tag.id}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold border ${
                  tag.tone === 'rose'
                    ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                    : tag.tone === 'amber'
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                    : tag.tone === 'cyan'
                    ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                }`}
              >
                {tag.label}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Row 3: 1-Tap Check Live in Official Provider App + Navigate */}
      <div className="grid grid-cols-5 gap-2">
        <a
          href={appLink.openUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          title={`เปิดแอป ${appLink.appName} เพื่อเช็กหัวว่างสด 100%`}
          className="col-span-2 min-h-[42px] py-2 px-2.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 font-extrabold text-xs border border-cyan-500/40 flex items-center justify-center gap-1 whitespace-nowrap truncate active:scale-95 transition"
        >
          <ExternalLink size={12} className="flex-shrink-0" />
          <span className="truncate">เช็กสด {shortAppLabel}</span>
        </a>

        <button
          onClick={(e) => {
            e.stopPropagation();
            onNavigate(station);
          }}
          className="col-span-3 min-h-[42px] py-2 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow active:scale-95 transition"
        >
          <Navigation size={14} className="stroke-[2.5]" />
          <span>นำทาง Google Maps</span>
        </button>
      </div>
    </div>
  );
}
