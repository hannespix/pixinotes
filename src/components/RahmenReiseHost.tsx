// M514: Die Rahmen-Reise lädt erst, wenn eine beginnt (Doppelklick auf einen Rahmentitel, Alt+Umschalt+P, Rahmen-Menü
// oder ein Vorführender, dem ich folge) — das Start-Paket trägt nur diesen Platzhalter und lib/rahmenReise.ts.
// M603: ebenso der Aufbau-Modus (Rahmen-Menü → „Aufbau festlegen …").
import { nachLazy } from '../lib/nachLazy';
import { Suspense, useSyncExternalStore } from 'react';
import { aufbauModusStand, reiseAbo, reiseStand, wegStand } from '../lib/rahmenReise';

const RahmenReiseSpaet = nachLazy(() => import('./RahmenReise'));
const AufbauModusSpaet = nachLazy(() => import('./AufbauModus'));
const WegSpielSpaet = nachLazy(() => import('./WegSpiel'));     // M615

export function RahmenReiseHost() {
  const stand = useSyncExternalStore(reiseAbo, reiseStand);
  const aufbau = useSyncExternalStore(reiseAbo, aufbauModusStand);
  const weg = useSyncExternalStore(reiseAbo, wegStand);
  return <>
    {stand ? <Suspense fallback={null}><RahmenReiseSpaet /></Suspense>
      : aufbau ? <Suspense fallback={null}><AufbauModusSpaet /></Suspense> : null}
    {weg && <Suspense fallback={null}><WegSpielSpaet key={weg.karte} /></Suspense>}
  </>;
}
