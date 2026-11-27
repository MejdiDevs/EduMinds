# Coins du tapis

Généré par `npm run cards` depuis `src/bench/mat.ts`. Ces quatre codes ne servent **qu'aux coins du tapis** de l'atelier :
les composants, eux, sont entièrement numériques (on les tire du plateau de l'application).

| Coin | Code | Feuille |
|---|---:|---|
| haut gauche | **24** | [coin-haut-gauche-code-24.svg](coin-haut-gauche-code-24.svg) |
| haut droite | **11** | [coin-haut-droite-code-11.svg](coin-haut-droite-code-11.svg) |
| bas gauche | **2** | [coin-bas-gauche-code-2.svg](coin-bas-gauche-code-2.svg) |
| bas droite | **6** | [coin-bas-droite-code-6.svg](coin-bas-droite-code-6.svg) |

- **Imprimer à 100 %** : chaque carré noir mesure 6 cm (vérifiez la barre de 5 cm).
- **Ne pas tourner les codes** : la flèche de chaque feuille pointe vers le haut du tapis. Un code tourné fausse la mesure du tapis.
- **La taille est libre** : posez les quatre feuilles en rectangle, sur une feuille A3 ou sur tout un bureau. L'application mesure l'écart
  entre les codes et l'atelier prend cette taille ; les pièces grandissent avec lui.
- Le tapis A3 tout prêt ([../tapis-a3.svg](../tapis-a3.svg), `tapis-a3.pdf`) porte déjà les quatre codes à leur place.
- PDF des quatre feuilles (A4) : `coins-tapis.pdf` (`npm run cards:pdf`).
