// Erfundene Visitenkarten (Personen, Firmen, Nummern, Adressen sind ausgedacht) — HTML, das Playwright als Bild abnimmt.
export const KARTEN = [
  {
    key: 'hell', titel: 'hell, klassisch quer',
    wahr: { name: 'Anna Berg', funktion: 'Leiterin Einkauf', firma: 'Nordlicht Design GmbH', telefone: [['+49 761 555 0123', 'Dienstlich'], ['+49 171 555 0199', 'Mobil']], emails: ['anna.berg@nordlicht-beispiel.de'], adresse: 'Lindenweg 12\n79098 Freiburg', web: 'www.nordlicht-beispiel.de' },
    w: 1050, h: 600,
    html: `<div style="background:#fff;color:#1d2330;font-family:'Liberation Sans';padding:60px 70px;height:100%;box-sizing:border-box">
      <div style="font-size:30px;font-weight:700;letter-spacing:.04em;color:#2b4a7a">Nordlicht Design GmbH</div>
      <div style="margin-top:70px;font-size:50px;font-weight:700">Anna Berg</div>
      <div style="font-size:28px;color:#555;margin-top:6px">Leiterin Einkauf</div>
      <div style="display:flex;gap:70px;margin-top:50px;font-size:24px;line-height:1.55">
        <div>Lindenweg 12<br>79098 Freiburg</div>
        <div>T +49 761 555 0123<br>M +49 171 555 0199<br>anna.berg@nordlicht-beispiel.de<br>www.nordlicht-beispiel.de</div>
      </div></div>`,
  },
  {
    key: 'dunkel', titel: 'dunkel, helle Schrift',
    wahr: { name: 'Jonas Keller', funktion: 'Projektleiter', firma: 'Keller & Söhne Holzbau KG', telefone: [['0761 555 4410', 'Dienstlich'], ['0160 555 7788', 'Mobil']], emails: ['j.keller@keller-holzbau-beispiel.de'], adresse: 'Am Sägewerk 3\n79199 Kirchzarten', web: 'www.keller-holzbau-beispiel.de' },
    w: 1050, h: 600,
    html: `<div style="background:#1f2a38;color:#f2f2ee;font-family:'DejaVu Sans';padding:56px 64px;height:100%;box-sizing:border-box">
      <div style="font-size:46px;font-weight:700">Jonas Keller</div>
      <div style="font-size:26px;color:#c8d0da;margin-top:8px">Projektleiter</div>
      <div style="font-size:28px;margin-top:40px;color:#e9c46a">Keller &amp; Söhne Holzbau KG</div>
      <div style="font-size:23px;line-height:1.6;margin-top:26px">Tel. 0761 555 4410 · Mobil 0160 555 7788<br>j.keller@keller-holzbau-beispiel.de<br>Am Sägewerk 3, 79199 Kirchzarten<br>www.keller-holzbau-beispiel.de</div></div>`,
  },
  {
    key: 'hoch', titel: 'Hochformat, zentriert',
    wahr: { name: 'Dr. Mira Sommer', funktion: 'Fachärztin für Allgemeinmedizin', firma: 'Praxis am Stadtgarten', telefone: [['07641 555 220', 'Dienstlich'], ['07641 555 229', 'Fax']], emails: ['praxis@stadtgarten-beispiel.de'], adresse: 'Gartenstraße 8\n79312 Emmendingen', web: '' },
    w: 600, h: 1000,
    html: `<div style="background:#fbfaf6;color:#22313a;font-family:'Liberation Serif';padding:70px 40px;height:100%;box-sizing:border-box;text-align:center">
      <div style="width:120px;height:120px;border-radius:50%;background:#7aa89a;margin:0 auto"></div>
      <div style="font-size:30px;margin-top:30px;letter-spacing:.06em">Praxis am Stadtgarten</div>
      <div style="font-size:42px;font-weight:700;margin-top:90px">Dr. Mira Sommer</div>
      <div style="font-size:24px;color:#555;margin-top:10px">Fachärztin für Allgemeinmedizin</div>
      <div style="font-size:24px;line-height:1.7;margin-top:80px">Gartenstraße 8<br>79312 Emmendingen<br>Telefon 07641 555 220<br>Fax 07641 555 229<br>praxis@stadtgarten-beispiel.de</div></div>`,
  },
  {
    key: 'logo', titel: 'mit Logo-Fläche links',
    wahr: { name: 'Lea Vogt', funktion: 'Vertrieb', firma: 'Bergquell Getränke AG', telefone: [['+49 7661 555 300', 'Dienstlich'], ['+49 152 555 3011', 'Mobil']], emails: ['lea.vogt@bergquell-beispiel.de'], adresse: 'Quellenweg 1\n79856 Hinterzarten', web: 'www.bergquell-beispiel.de' },
    w: 1050, h: 600,
    html: `<div style="display:flex;height:100%;font-family:'Inter'">
      <div style="width:330px;background:#0e6e5c;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center">
        <div style="width:110px;height:110px;border:10px solid #fff;border-radius:50% 50% 50% 0;transform:rotate(-45deg)"></div>
        <div style="font-size:26px;font-weight:700;margin-top:34px;text-align:center">Bergquell<br>Getränke AG</div></div>
      <div style="flex:1;background:#fff;color:#20262e;padding:60px 50px">
        <div style="font-size:44px;font-weight:600">Lea Vogt</div>
        <div style="font-size:24px;color:#0e6e5c;margin-top:6px">Vertrieb</div>
        <div style="font-size:22px;line-height:1.65;margin-top:44px">Telefon +49 7661 555 300<br>Mobil +49 152 555 3011<br>lea.vogt@bergquell-beispiel.de<br>Quellenweg 1 · 79856 Hinterzarten<br>www.bergquell-beispiel.de</div></div></div>`,
  },
  {
    key: 'zweisprachig', titel: 'zweisprachig (deutsch/englisch)',
    wahr: { name: 'Tobias Brandt', funktion: 'Leiter Vertrieb / Head of Sales', firma: 'Solaris Energiesysteme GmbH', telefone: [['+49 761 555 8800', 'Dienstlich'], ['+49 172 555 8812', 'Mobil']], emails: ['tobias.brandt@solaris-beispiel.de'], adresse: 'Sonnenallee 40\n79108 Freiburg\nGermany', web: 'www.solaris-beispiel.de' },
    w: 1050, h: 600,
    html: `<div style="background:#fff;color:#1b1f24;font-family:'Carlito';padding:54px 66px;height:100%;box-sizing:border-box">
      <div style="display:flex;justify-content:space-between;align-items:flex-start"><div style="font-size:30px;font-weight:700;color:#d98a00">Solaris Energiesysteme GmbH</div><div style="width:70px;height:70px;background:#d98a00;border-radius:50%"></div></div>
      <div style="font-size:46px;font-weight:700;margin-top:44px">Tobias Brandt</div>
      <div style="font-size:24px;color:#444;margin-top:4px">Leiter Vertrieb</div><div style="font-size:24px;color:#444;font-style:italic">Head of Sales</div>
      <div style="font-size:22px;line-height:1.55;margin-top:30px;display:flex;gap:60px"><div>Sonnenallee 40<br>79108 Freiburg<br>Germany</div>
      <div>Phone +49 761 555 8800<br>Mobile +49 172 555 8812<br>Email tobias.brandt@solaris-beispiel.de<br>www.solaris-beispiel.de</div></div></div>`,
  },
  {
    key: 'kuerzel', titel: 'dicht mit Kürzeln in einer Zeile',
    wahr: { name: 'Sabine Roth', funktion: 'Referentin Öffentlichkeitsarbeit', firma: 'Landesamt für Wasserwirtschaft', telefone: [['0761 555 2210', 'Dienstlich'], ['0761 555 2299', 'Fax'], ['0175 555 2210', 'Mobil']], emails: ['sabine.roth@lfw-beispiel.de'], adresse: 'Flussstraße 21\n79104 Freiburg', web: 'www.lfw-beispiel.de' },
    w: 1050, h: 600,
    html: `<div style="background:#f4f6f8;color:#1c2a36;font-family:'FreeSans';padding:56px 60px;height:100%;box-sizing:border-box">
      <div style="font-size:27px;font-weight:700">Landesamt für Wasserwirtschaft</div>
      <div style="height:4px;background:#3a7ca5;width:120px;margin:14px 0 46px"></div>
      <div style="font-size:42px;font-weight:700">Sabine Roth</div>
      <div style="font-size:24px;margin-top:4px">Referentin Öffentlichkeitsarbeit</div>
      <div style="font-size:21px;line-height:1.7;margin-top:46px">Flussstraße 21 | 79104 Freiburg<br>T 0761 555 2210 | F 0761 555 2299 | M 0175 555 2210<br>E sabine.roth@lfw-beispiel.de | W www.lfw-beispiel.de</div></div>`,
  },
  {
    key: 'gedreht', titel: 'als Foto, leicht gedreht (4°), Tisch, Schatten', foto: { grad: 4, tisch: '#8f8a83', rauschen: 6 },
    wahr: { name: 'Clara Neumann', funktion: 'Geschäftsführerin', firma: 'Neumann Gartenbau GmbH', telefone: [['07633 555 120', 'Dienstlich'], ['0151 555 1207', 'Mobil']], emails: ['c.neumann@neumann-garten-beispiel.de'], adresse: 'Rebenweg 5\n79219 Staufen', web: 'www.neumann-garten-beispiel.de' },
    w: 1050, h: 600,
    html: `<div style="background:#fffdf8;color:#2a3b23;font-family:'Liberation Sans';padding:60px 70px;height:100%;box-sizing:border-box">
      <div style="font-size:30px;font-weight:700;color:#4f7a35">Neumann Gartenbau GmbH</div>
      <div style="font-size:46px;font-weight:700;margin-top:64px">Clara Neumann</div>
      <div style="font-size:26px;color:#555">Geschäftsführerin</div>
      <div style="font-size:23px;line-height:1.6;margin-top:40px">Rebenweg 5, 79219 Staufen<br>Tel. 07633 555 120 · Mobil 0151 555 1207<br>c.neumann@neumann-garten-beispiel.de · www.neumann-garten-beispiel.de</div></div>`,
  },
  {
    key: 'foto', titel: 'als Foto, Holztisch, −7°, etwas unscharf und verrauscht', foto: { grad: -7, tisch: 'holz', unschaerfe: 0.9, rauschen: 14, jpeg: 0.8 },
    wahr: { name: 'Felix Hartmann', funktion: 'Steuerberater', firma: 'Hartmann Steuerberatung', telefone: [['0761 555 6060', 'Dienstlich']], emails: ['kanzlei@hartmann-steuer-beispiel.de'], adresse: 'Kaiser-Joseph-Straße 200\n79098 Freiburg', web: 'www.hartmann-steuer-beispiel.de' },
    w: 1050, h: 600,
    html: `<div style="background:#fff;color:#1a1a1a;font-family:'DejaVu Serif';padding:66px 70px;height:100%;box-sizing:border-box">
      <div style="font-size:48px;font-weight:700">Felix Hartmann</div>
      <div style="font-size:27px;color:#444;margin-top:6px">Steuerberater</div>
      <div style="font-size:27px;margin-top:44px;color:#7a1f1f">Hartmann Steuerberatung</div>
      <div style="font-size:23px;line-height:1.6;margin-top:20px">Kaiser-Joseph-Straße 200, 79098 Freiburg<br>Telefon 0761 555 6060<br>kanzlei@hartmann-steuer-beispiel.de<br>www.hartmann-steuer-beispiel.de</div></div>`,
  },
  {
    key: 'minimal', titel: 'minimal, Name klein, Firma groß (Logo-Schrift)',
    wahr: { name: 'Paul Schuster', funktion: 'Grafiker', firma: 'Studio Kranich', telefone: [['0176 555 9090', 'Mobil']], emails: ['paul@studio-kranich-beispiel.de'], adresse: '', web: 'studio-kranich-beispiel.de' },
    w: 1050, h: 600,
    html: `<div style="background:#e8e2d6;color:#222;font-family:'Inter';padding:70px;height:100%;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between">
      <div style="font-size:70px;font-weight:800;letter-spacing:-.01em">Studio Kranich</div>
      <div style="font-size:24px;line-height:1.6"><b>Paul Schuster</b> · Grafiker<br>0176 555 9090<br>paul@studio-kranich-beispiel.de<br>studio-kranich-beispiel.de</div></div>`,
  },
  {
    key: 'behoerde', titel: 'Behörde, Großbuchstaben-Name, Postfach',
    wahr: { name: 'Martin Weber', funktion: 'Sachbearbeiter Bauordnung', firma: 'Stadtverwaltung Musterhausen', telefone: [['07621 555 401', 'Dienstlich'], ['07621 555 499', 'Fax']], emails: ['martin.weber@musterhausen-beispiel.de'], adresse: 'Postfach 1120\n79540 Musterhausen', web: 'www.musterhausen-beispiel.de' },
    w: 1050, h: 600,
    html: `<div style="background:#fff;color:#111;font-family:'Liberation Sans';padding:54px 64px;height:100%;box-sizing:border-box">
      <div style="font-size:26px;font-weight:700">Stadtverwaltung Musterhausen</div><div style="font-size:21px;color:#555">Fachbereich Bauen und Umwelt</div>
      <div style="font-size:40px;font-weight:700;margin-top:52px;letter-spacing:.05em">MARTIN WEBER</div>
      <div style="font-size:24px;margin-top:4px">Sachbearbeiter Bauordnung</div>
      <div style="font-size:21px;line-height:1.65;margin-top:36px">Postfach 1120 · 79540 Musterhausen<br>Telefon: 07621 555 401 · Telefax: 07621 555 499<br>E-Mail: martin.weber@musterhausen-beispiel.de<br>Internet: www.musterhausen-beispiel.de</div></div>`,
  },
];

/** Karte als PNG/JPEG-Bild (data-Adresse); Foto-Varianten liegen gedreht auf einem Tisch, mit Schatten und Rauschen */
export async function karteBild(browser, k) {
  const p = await browser.newPage({ viewport: { width: 1700, height: 1400 }, deviceScaleFactor: 1 });
  await p.setContent(`<html><body style="margin:0;background:#fff"><div id="k" style="width:${k.w}px;height:${k.h}px;overflow:hidden">${k.html}</div></body></html>`);
  await p.evaluate(() => document.fonts.ready);
  const png = await p.locator('#k').screenshot({ type: 'png' });
  let url = `data:image/png;base64,${png.toString('base64')}`;
  if (k.foto) {
    url = await p.evaluate(async ([src, f]) => {
      const img = new Image(); img.src = src; await img.decode();
      const W = Math.round(img.width * 1.45); const H = Math.round(img.height * 1.7);
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const g = c.getContext('2d');
      if (f.tisch === 'holz') {
        g.fillStyle = '#8a5a35'; g.fillRect(0, 0, W, H);
        for (let y = 0; y < H; y += 3) { g.fillStyle = `rgba(${60 + (y * 7) % 40},${35 + (y * 3) % 20},15,${0.12 + 0.1 * Math.sin(y / 17)})`; g.fillRect(0, y, W, 2); }
      } else { g.fillStyle = f.tisch; g.fillRect(0, 0, W, H); }
      g.save(); g.translate(W / 2, H / 2); g.rotate((f.grad * Math.PI) / 180);
      g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 30; g.shadowOffsetX = 14; g.shadowOffsetY = 18;
      g.fillStyle = '#fff'; g.fillRect(-img.width / 2, -img.height / 2, img.width, img.height);
      g.shadowColor = 'transparent';
      if (f.unschaerfe) g.filter = `blur(${f.unschaerfe}px)`;
      g.drawImage(img, -img.width / 2, -img.height / 2);
      g.restore();
      // Licht von links oben, Rauschen wie bei einem Handyfoto
      const v = g.createLinearGradient(0, 0, W, H); v.addColorStop(0, 'rgba(255,255,255,.10)'); v.addColorStop(1, 'rgba(0,0,0,.12)');
      g.fillStyle = v; g.fillRect(0, 0, W, H);
      const d = g.getImageData(0, 0, W, H); let s = 12345;
      const zufall = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
      for (let i = 0; i < d.data.length; i += 4) { const n = (zufall() - 0.5) * 2 * (f.rauschen ?? 0); d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; }
      g.putImageData(d, 0, 0);
      return c.toDataURL('image/jpeg', f.jpeg ?? 0.88);
    }, [url, k.foto]);
  }
  await p.close();
  return url;
}

const norm = (s) => String(s ?? '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/^(dr|prof)\.?\s+/i, '').replace(/[^a-z0-9@.]+/g, ' ').trim();
const webNorm = (s) => String(s ?? '').toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '');
const ziff = (s) => String(s ?? '').replace(/\D/g, '').replace(/^0049/, '0').replace(/^49/, '0');

/** Trefferquote je Feld: 1 = richtig, 0 = falsch/leer; Rufnummern und E-Mails als Anteil; null = Feld gibt es auf der Karte nicht */
export function bewerten(wahr, d) {
  const r = {};
  const text = (f) => (wahr[f] ? (norm(d[f]) === norm(wahr[f]) ? 1 : 0) : (d[f] ? 0 : null));
  r.name = text('name'); r.funktion = text('funktion'); r.firma = text('firma');
  r.adresse = wahr.adresse ? (norm(d.adresse) === norm(wahr.adresse) ? 1 : 0) : null;
  r.web = wahr.web ? (webNorm(d.web) === webNorm(wahr.web) ? 1 : 0) : null;
  const tel = (d.telefone ?? []).map((t) => ({ z: ziff(t.nummer), art: t.art }));
  r.telefone = wahr.telefone.length ? wahr.telefone.filter(([n]) => tel.some((t) => t.z === ziff(n))).length / wahr.telefone.length : null;
  r.telArt = wahr.telefone.length ? wahr.telefone.filter(([n, a]) => tel.some((t) => t.z === ziff(n) && t.art === a)).length / wahr.telefone.length : null;
  r.falscheNummern = tel.filter((t) => !wahr.telefone.some(([n]) => ziff(n) === t.z)).length;
  const mails = (d.emails ?? []).map((m) => m.toLowerCase());
  r.emails = wahr.emails.length ? wahr.emails.filter((m) => mails.includes(m.toLowerCase())).length / wahr.emails.length : null;
  return r;
}
