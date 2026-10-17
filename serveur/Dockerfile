# À construire depuis la racine du dépôt : docker build -f serveur/Dockerfile .
FROM node:24-alpine AS construction
WORKDIR /depot
COPY moteur/package*.json moteur/
RUN npm --prefix moteur ci
COPY moteur moteur
COPY serveur/package*.json serveur/
RUN npm --prefix serveur ci
COPY serveur serveur
RUN npm --prefix serveur run build && npm --prefix serveur prune --omit=dev

FROM node:24-alpine
WORKDIR /depot
ENV NODE_ENV=production
COPY --from=construction /depot/moteur/package.json moteur/package.json
COPY --from=construction /depot/moteur/dist moteur/dist
COPY --from=construction /depot/serveur/package.json serveur/package.json
COPY --from=construction /depot/serveur/node_modules serveur/node_modules
COPY --from=construction /depot/serveur/dist serveur/dist
WORKDIR /depot/serveur
EXPOSE 3000
CMD ["node", "dist/index.js"]
