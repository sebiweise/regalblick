# Die App nutzt das veröffentlichte Image. In Home Assistant gehört /data root
# (der Supervisor legt dort options.json ab), deshalb läuft der Server hier als root.
FROM ghcr.io/sebiweise/regalblick:0.1.1
USER root
CMD ["node", "dist/main.js"]
