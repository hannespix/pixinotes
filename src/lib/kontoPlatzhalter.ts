// M611: ERZEUGT von werkzeug/konto-platzhalter.mjs — nicht von Hand ändern.
//
// Das Platzhalter-Bild eines Konto-Verweises (320×84, zwei Farben, 654 Byte): „Inhalt liegt im PixiNotes-Konto. Erscheint er nicht: PixiNotes neu laden."
// Ein Verweis ist dieses PNG, gefolgt von seiner Marke (lib/kontoInhalte.ts). Die Länge ist durch 3 teilbar — der
// Base64-Text ist darum ein fester Anfang, an dem sich ein Verweis ohne Dekodieren erkennen lässt.
// WICHTIG: Wer das Bild ändert, ändert den Anfang aller Verweise. Ältere Verweise bleiben nur lesbar, wenn ihr Anfang
// in PLATZHALTER_FRUEHER stehen bleibt.
export const PLATZHALTER_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAUAAAABUAQMAAADJbnzQAAAABlBMVEWAgIB4eHgEspimAAAAAnRSTlMk/6p5wxMAAAATdEVYdENvbW1lbnQAUGl4aU5vdGVzLi6xfyYqAAACFklEQVR42u3Uz2vTYBgH8CeJzIpTe/Dwlo21zILXlohGDF0pJVRRxJsHD1leSXYos9DLhDHeUlwrdq2hB1tk29Hr/oSExGWH0p4HOwwCq4dZepwQf5B2COkP6FXMF17ICx+ePPA+7wvgx4+ffy0ERCYIAKK76KksBhpILkyKQDkizYkUABgEmAkQM8OCVBWAE92NBWOQzTn8myLqf+8rXWpbZnlsdW5B++qOVRuBF866Ugwdn/Tx78K2gnlF2W0S50anu0u8sNGeU5hQs3KKHxaq2L6/zoYa4KAe5jQvXDxMKMzCj8opjhecVeNBll3ZX3JQNh8bg/JfSFYNNsuulPbOJsJDhQkVhhDb8R6LQLPQeX781z23R2cAFRw/s0NNzdhp5RcqozCPi6h/nnOhzMZsoxMmulXJ1+YnntD8jAdOncw6Ghf+7fhf3oDLBKYbx73RA0iSEC5fMS6nCebGi4kAEfczSZAGNiSnwC83N7lPHH/AVV99Q09u23y3yhhlajGxkfPCliqnm5HXWqsuE/Q4WpfTx3Q0oy8LzxreHitByVQjKc08EEj4yPycyryko2s6LbwreyuWgpKjRrYGcClgfkg9b9N3j/SE8HMEko+SpkaSA4gCZi2VoehoQF8WCiOwrErpAawLBF2LlqSnL4Y9fvXCX7WqtKEiXjP3hDV0/V6RV/bpO5b+KPH2vT+Jfvz4mTV/AJeK0IbiTjkUAAAAAElFTkSuQmCC';
/** Anfänge früherer Fassungen des Bildes — Verweise mit ihnen werden weiter gelesen */
export const PLATZHALTER_FRUEHER: string[] = [];
