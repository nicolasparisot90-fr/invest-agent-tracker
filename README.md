# Invest Agent Tracker

Application full-stack d'analyse de portefeuille, construite avec React, TypeScript, Express et les cotations Yahoo Finance.

## Demarrage

```powershell
npm install
npm run dev
```

L'application demarre sur `http://localhost:5173`. L'API ecoute sur `http://localhost:3001`.

## Fonctionnalites

- Cotations historiques reelles via Yahoo Finance
- MM20, MM50, MM200, RSI14, MACD, Bollinger, ATR14
- Supports, resistances, volumes, performances sur 5 jours / 1 mois / 3 mois / 6 mois
- Scoring technique, momentum, volume, fondamentaux, valorisation et contexte
- Zones d'achat, stop-loss, objectifs, ratio rendement/risque
- Liste configurable et gestion des positions
- Aucun ordre execute automatiquement

Les donnees fondamentales non disponibles sont affichees comme `N/A`; elles ne sont jamais estimees ni inventees.