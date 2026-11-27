# Cartes

Généré par `npm run cards` depuis `src/ar/cards.ts` : ne pas modifier à la main (`npm test` échoue si ce dossier est périmé).
Le PDF prêt à imprimer est `eduminds-cartes.pdf` (`npm run cards:pdf`).

**Imprimer à 100 %** (taille réelle), papier mat de préférence. **Découper sur les repères** : chaque carte mesure 51 × 63 mm. Le carré blanc du code mesure exactement 45 mm et se trouve au centre : c'est ce que la caméra lit. Les ronds sur les bords sont les « prises » : on rapproche deux cartes bord contre bord, prise contre prise.

| Code | Carte | À quoi elle sert |
|---:|---|---|
| 1 | [Alimentation 12 V](01-alimentation-12-v.svg) | Source 12 V : + à droite, − à gauche. |
| 2 | [Alimentation 9 V](02-alimentation-9-v.svg) | Source 9 V : + à droite, − à gauche. |
| 3 | [Alimentation 5 V](03-alimentation-5-v.svg) | Source 5 V : + à droite, − à gauche. |
| 4 | [LED rouge](04-led-rouge.svg) | S’allume si le courant passe dans le bon sens. |
| 5 | [LED verte](05-led-verte.svg) | LED verte : s’allume dès 2,1 V. |
| 6 | [LED jaune](06-led-jaune.svg) | LED jaune : s’allume dès 2,1 V. |
| 7 | [Interrupteur (ouvert)](07-interrupteur-ouvert.svg) | Interrupteur ouvert : le courant ne passe pas. |
| 8 | [Interrupteur (fermé)](08-interrupteur-ferme.svg) | Interrupteur fermé : le courant passe. |
| 9 | [LED bleue](09-led-bleue.svg) | LED bleue : exige plus de 3 V pour s’allumer. |
| 10 | [Diode 1N4007](10-diode-1n4007.svg) | Diode : le courant ne passe que dans un sens. |
| 11 | [Ampoule 12 V](11-ampoule-12-v.svg) | Ampoule 12 V : brille d’autant plus qu’elle reçoit de courant. |
| 22 | [Résistance 220 Ω](22-resistance-220-ohm.svg) | Limite le courant. Trop faible : la LED grille. |
| 23 | [Résistance 1 kΩ](23-resistance-1-kohm.svg) | Limite le courant : la LED s’allume sans risque. |
| 24 | [Capteur 3,3 V](24-capteur-3-3-v.svg) | Capteur 3,3 V : ne pas dépasser 3,3 V. |
| 25 | [Régulateur 3,3 V](25-regulateur-3-3-v.svg) | Transforme 12 V en 3,3 V. |
| 26 | [Potentiomètre](26-potentiometre.svg) | Résistance réglable, curseur en haut. |
| 27 | [Bouton (relâché)](27-bouton-relache.svg) | Bouton relâché : circuit ouvert. |
| 28 | [Bouton (appuyé)](28-bouton-appuye.svg) | Bouton appuyé : circuit fermé. |
| 29 | [Fusible 500 mA](29-fusible-500-ma.svg) | Fond au-dessus de 500 mA et coupe le circuit. |
| 30 | [Résistance 10 Ω](30-resistance-10-ohm.svg) | Très faible résistance : fort courant. |
| 31 | [Résistance 10 kΩ](31-resistance-10-kohm.svg) | Forte résistance : très peu de courant. |
| 32 | [Résistance 100 Ω](32-resistance-100-ohm.svg) | Faible résistance : courant plutôt fort. |
| 33 | [Résistance 470 Ω](33-resistance-470-ohm.svg) | Bonne valeur pour une LED sur 9 V. |
| 34 | [Résistance 2,2 kΩ](34-resistance-2-2-kohm.svg) | Résistance moyenne : courant faible. |
| 35 | [Résistance 4,7 kΩ](35-resistance-4-7-kohm.svg) | Résistance moyenne : courant faible. |
| 36 | [Résistance 100 kΩ](36-resistance-100-kohm.svg) | Très forte résistance : presque rien ne passe. |
| 37 | [Fusible 200 mA](37-fusible-200-ma.svg) | Fond au-dessus de 200 mA et coupe le circuit. |
| 38 | [Fusible 1 A](38-fusible-1-a.svg) | Fond au-dessus de 1 A : protège les gros circuits. |
| 40 | [Fil (cavalier)](40-fil-cavalier.svg) | Fil : relie deux cartes ou ferme une boucle. |
| 41 | [Fil (cavalier)](41-fil-cavalier.svg) | Fil : relie deux cartes ou ferme une boucle. |
| 42 | [Fil (cavalier)](42-fil-cavalier.svg) | Fil : relie deux cartes ou ferme une boucle. |

**Le tapis** ([tapis-a3.svg](tapis-a3.svg), PDF A3 : `tapis-a3.pdf`) sert à l'atelier : A3 à 100 %, les quatre repères mesurent 6 cm. Ses codes de coin, une feuille A4 par coin pour un tapis de n'importe quelle taille : [coins-tapis/](coins-tapis/README.md) (haut gauche 24, haut droite 11, bas gauche 2, bas droite 6).

Feuilles : [1](feuille-1.svg), [2](feuille-2.svg), [3](feuille-3.svg)
