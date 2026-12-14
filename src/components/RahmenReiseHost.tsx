// M514: Die Rahmen-Reise lädt erst, wenn eine beginnt (Doppelklick auf einen Rahmentitel, Alt+Umschalt+P, Rahmen-Menü
// oder ein Vorführender, dem ich folge) — das Start-Paket trägt nur diesen Platzhalter und lib/rahmenReise.ts.
// M603: ebenso der Aufbau-Modus (Rahmen-Menü → „Aufbau festlegen …").
import { nachLazy } from '../lib/nachLazy';
import { Suspense, useSyncExternalStore } from 'react';
import { aufbauModusStand, reiseAbo, reiseStand } from '../lib/rahmenReise';

const RahmenReiseSpaet = nachLazy(() => import('./RahmenReise'));
const AufbauModusSpaet = nachLazy(() => import('./AufbauModus'));

export function RahmenReiseHost() {
  const stand = useSyncExternalStore(reiseAbo, reiseStand);
  const aufbau = useSyncExternalStore(reiseAbo, aufbauModusStand);
  return stand ? <Suspense fallback={null}><RahmenReiseSpaet /></Suspense>
    : aufbau ? <Suspense fallback={null}><AufbauModusSpaet /></Suspense> : null;
}
