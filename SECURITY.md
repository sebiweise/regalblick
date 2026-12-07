# Sicherheit

Regalblick ist für das Heimnetz gedacht. Die Web-Oberfläche lässt sich mit `ADMIN_PASSWORD` schützen; die Bild-Endpunkte für Displays (`/display/…`, `/kindle.png`, `/group/…/preview.png`) bleiben bewusst offen, damit Displays nur `curl` brauchen. Unbekannte Display-IDs melden sich dort selbst an (höchstens 50). Den Server deshalb nicht ungeschützt ins Internet stellen.

## Melden

Bitte melde Sicherheitsprobleme **vertraulich** über [GitHub Security Advisories](https://github.com/sebiweise/regalblick/security/advisories/new), nicht als öffentliches Issue. Beschreibe, wie sich das Problem nachstellen lässt, und schicke keine echten Zugangsdaten mit.

## Unterstützte Versionen

Sicherheitskorrekturen gibt es für die jeweils neueste Version.
