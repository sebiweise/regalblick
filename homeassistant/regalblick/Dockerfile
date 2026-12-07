# Die App nutzt das veröffentlichte Image. In Home Assistant gehört /data root
# (der Supervisor legt dort options.json ab). Der Container startet deshalb als root;
# src/main.ts übergibt /data an „node“ und wechselt vor dem Serverstart zu diesem Nutzer.
FROM ghcr.io/sebiweise/regalblick:0.1.1
# nosemgrep: dockerfile.security.last-user-is-root.last-user-is-root
USER root
CMD ["node", "dist/main.js"]
