═══════════════════════════════════════════════════════════════════════
  ⚠ BELANGRIJK — PAGE DATA MAP ⚠
═══════════════════════════════════════════════════════════════════════

Deze map bevat de LIVE page-content van de website.

  • <naam>.js      → HTML-content van één pagina
  • menu.json      → menu-structuur (volgorde, titels, parent/child)

═══════════════════════════════════════════════════════════════════════
  GOUDEN REGEL VOOR DEPLOY
═══════════════════════════════════════════════════════════════════════

  NOOIT de content/ map vanaf je LOKALE machine naar de SERVER uploaden.

  De server is de "source of truth" voor page-data — alle edits die je
  via de editor maakt komen hier binnen. Als je lokaal uploadt dan
  overschrijf je die edits met een (meestal oudere) lokale snapshot.

  Bij FileZilla:
    • Sluit content/ expliciet uit bij uploads, OF
    • Download content/ EERST van server naar lokaal vóór upload, OF
    • Kopieer alleen specifieke files (geen hele map) bij uploaden

═══════════════════════════════════════════════════════════════════════
  DATA TERUGHALEN ALS HET MISGAAT
═══════════════════════════════════════════════════════════════════════

  1. Browser localStorage (als je in dezelfde browser gewerkt hebt):
     F12 → Application → Local Storage → zoek keys met "page_" prefix

  2. Server file-system: SSH naar de VPS en check of oude files er nog
     zijn (meestal weg bij overschrijving, maar filesystem snapshots
     van het VPS-hostingbedrijf kunnen ze soms terughalen).

  3. side-backup.tar.gz in var/www/ op de server (periodieke backup).

═══════════════════════════════════════════════════════════════════════
