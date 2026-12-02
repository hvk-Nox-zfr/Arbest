# ARBEST GTA V29 — continuité des avatars

- Le modèle détaillé des PNJ reste visible quand ils meurent : le jeu ne réaffiche plus le mannequin procédural.
- Les PNJ détaillés reçoivent une pose de chute sur le même avatar, avec un pivot au niveau du bassin et une flexion des articulations.
- Le pistolet visuel du joueur est reparenté à l'os `RightHand` et reçoit une transformation locale au poignet, au lieu de conserver l'ancienne position monde qui le faisait flotter.
- Les autres commandes et le système de jeu restent inchangés.

Le système de chute phototexturée est une animation de jeu, pas une simulation physique anatomique. Le chargement Ara 3D dépend toujours du CDN utilisé par la version V28.
