import React from 'react';
import {
  Star,
  Globe,
  Phone,
  Compass,
} from 'lucide-react';
import { MapSearchResult } from '../types/agent';

interface PlacesCardListProps {
  data: MapSearchResult;
  onOpenMap: () => void;
  onSelectPlace: (placeId: string) => void;
  onInvestigateWebsite: (websiteUrl: string, companyName: string) => void;
}

export const PlacesCardList: React.FC<PlacesCardListProps> = ({
  data,
  onOpenMap,
  onSelectPlace,
  onInvestigateWebsite,
}) => {
  const { query, places } = data;

  if (!places || places.length === 0) return null;

  return (
    <div className="mt-3 bg-slate-50 dark:bg-neutral-900/90 border border-slate-200 dark:border-[#2f2f2f] rounded-2xl overflow-hidden shadow-sm">
      {/* Top Banner */}
      <div className="px-4 py-3 bg-emerald-50/70 dark:bg-emerald-950/30 border-b border-slate-200 dark:border-[#2f2f2f] flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-emerald-600/15 text-emerald-600 dark:text-emerald-400">
            <Compass className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5 tabular-nums">
              <span>Empresas e Fornecedores</span>
              <span aria-hidden="true" className="text-slate-400">·</span>
              <span className="font-normal text-emerald-600 dark:text-emerald-400">
                {places.length} encontradas
              </span>
            </h4>
            {query && (
              <p className="text-[11px] text-slate-500 dark:text-neutral-400 truncate max-w-xs mt-0.5">
                Pesquisa: "{query}"
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Cards Scrollable List */}
      <div className="p-3 grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-96 overflow-y-auto">
        {places.map((place) => (
          <div
            key={place.id}
            onClick={() => {
              onSelectPlace(place.id);
              onOpenMap();
            }}
            className="p-3 rounded-xl bg-white dark:bg-[#1e1e1e] border border-slate-200 dark:border-[#2f2f2f] hover:border-emerald-500/60 flex flex-col justify-between transition-all cursor-pointer"
          >
            <div>
              <div className="flex items-start justify-between gap-1.5">
                <h5 className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-1">
                  {place.name}
                </h5>
                {place.openNow !== undefined && (
                  <span
                    className={`text-[10px] font-medium shrink-0 ${
                      place.openNow
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {place.openNow ? 'Aberto' : 'Fechado'}
                  </span>
                )}
              </div>

              {place.category && (
                <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium mt-0.5">
                  {place.category}
                </p>
              )}

              <p className="text-[11px] text-slate-500 dark:text-neutral-400 mt-1 line-clamp-2">
                {place.formattedAddress}
              </p>

              <div className="flex items-center gap-3 mt-1.5 text-[11px] tabular-nums">
                {place.rating && (
                  <div className="flex items-center gap-1 text-amber-500 dark:text-amber-400 font-semibold">
                    <Star className="w-3 h-3 fill-amber-400" />
                    <span>{place.rating.toFixed(1)}</span>
                    {place.userRatingsTotal && (
                      <span className="text-slate-400 dark:text-neutral-500 text-[10px]">
                        ({place.userRatingsTotal})
                      </span>
                    )}
                  </div>
                )}

                {place.phoneNumber && (
                  <div className="flex items-center gap-1 text-slate-500 dark:text-neutral-400">
                    <Phone className="w-3 h-3 text-slate-400 dark:text-neutral-500 shrink-0" />
                    <span className="truncate">{place.phoneNumber}</span>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5 mt-2 text-[11px] text-slate-500 dark:text-neutral-400">
                <Globe className="w-3 h-3 text-emerald-500 dark:text-emerald-400 shrink-0" />
                <span>{place.website ? 'Website próprio ativo' : 'Sem website registado'}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
