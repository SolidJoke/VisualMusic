# VisualMusic — voir, entendre et composer la théorie musicale

🌍 **[Essayer en ligne](https://visualmusiccoach.netlify.app)** — rien à installer, tout se passe dans le navigateur (le plein écran est plus confortable).

VisualMusic affiche la théorie musicale sur un **piano**, une **guitare** et une **basse**, et la fait sonner : chaque accord, chaque gamme, chaque position est dessiné sur l'instrument et joué en même temps. Un **Studio** génère des boucles dans 27 styles (pop, jazz, rock, urbain, monde, électro dont techno et psytrance) que l'on retouche, puis exporte en MIDI vers son logiciel de musique.

**Pour qui ?** Les musiciens qui apprennent la théorie, les guitaristes, bassistes et pianistes qui veulent *voir* où sont les notes, et les producteurs de musique électronique (utilisateurs d'Ableton, propriétaires d'un Behringer TD-3) qui veulent partir d'une boucle juste.

## Ce que vous pouvez faire

- **Dictionnaire** : choisissez un accord ou une gamme, voyez-les sur le clavier et les manches, écoutez-les ; « Accords avec cette note » liste les accords qui contiennent une note donnée.
- **Studio** : choisissez un style, la tonalité et le tempo ; la progression, la batterie et la basse se génèrent et se jouent en boucle.
- **Composer** : enchaînez des sections, retouchez la progression, réglez la chance de chaque coup, le balancé et l'humanisation, et la batterie piste par piste (grosse caisse, caisse claire, charley…).
- **Basse électro** : une ligne de basse techno ou psytrance générée, et sa **fiche TD-3** à saisir pas à pas sur un Behringer TD-3 (impression possible).
- **Export MIDI** : un fichier par piste (batterie, accords, basse), ou, au choix, un seul fichier qui réunit les pistes, pour Ableton Live ou tout autre logiciel.
- **Partout** : une seule page qui s'adapte au téléphone, à la tablette et à l'ordinateur ; interface en français, anglais, portugais et chinois.

## Pour les développeurs

Node 22 (voir `.nvmrc`).

```bash
npm ci          # installer
npm run dev     # lancer en local
npm test        # tests unitaires (Vitest)
```

Pile : React, Vite, Tone.js, @tonejs/midi, Vitest ; Playwright pour les sondes de mesure (`npm run s1:probe`, `npm run audio:check`). L'architecture est décrite dans [ARCHITECTURE.md](ARCHITECTURE.md).

## Crédits

Créé et développé par **Gabriel Resende**. Projet open source : forks, PR et *issues* sont bienvenus.
☕ [Soutenir le projet sur Ko-fi](https://ko-fi.com/gabrielgsdresende)

Le piano échantillonné est le **Salamander Grand Piano** d'**Alexander Holm**, sous licence [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Les fichiers sont hébergés par l'application elle-même (`public/samples/piano/`, voir `CREDITS.txt` dans ce dossier).
