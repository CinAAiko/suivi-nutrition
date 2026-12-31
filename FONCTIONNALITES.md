# Portail Famille & Suivi Nutrition & Quête — Documentation complète des fonctionnalités

Portail personnel et familial **multi-applications PWA mobile-first** avec support complet **Clair / Sombre / Auto** (défaut `Auto`, suivant `prefers-color-scheme`) :
- **`/`** : lanceur d'applications (`src/app/page.tsx`, piloté par `src/lib/apps.ts`).
- **`/nutrition`** : sous-application autonome et isolée **Suivi Nutrition & Quête** (suivi des **macronutriments**, **catalogue d'aliments** et **recettes partagées** entre 2 profils famille, module **Quête Déficit & Poids** basé sur Mifflin-St Jeor, et module **Tendances**).
- **`/dvd`** : sous-application autonome et isolée **DVDthèque Famille** (accent `#f59e0b`, collection physique & streaming, étagères à étages, prêts/manquants, visionnages multi-membres, import JSON Gemini et tirage au sort).
- **`/backup`** : sous-application autonome et isolée **Sauvegardes Portail** (accent `#38bdf8`, export JSON paginé > 1 000 lignes et restauration avec choix **Fusion (upsert)** ou **Remplacement complet**, ensemble ou séparément, compatible Supabase et `localStorage`).

---

## 1. Vue d'ensemble & Architecture technique

| Élément | Détail |
| :--- | :--- |
| **Framework** | Next.js `15.5.31` (App Router) + React `19.1.0` + TypeScript strict |
| **Styles & Icônes** | Tailwind CSS `3.4.17` + `lucide-react` + `recharts` (Module 3) |
| **Base de données** | Supabase (`@supabase/supabase-js`) avec **fallback automatique `localStorage`** |
| **Portail multi-apps** | `src/app/page.tsx` affiche les applications déclarées dans `src/lib/apps.ts` (`PORTAL_APPS`) avec des balises natives `<a href="...">` (et **non** `<Link>`) pour les apps actives afin que Safari iOS recharge intégralement `<link rel="manifest">` et `<meta name="apple-mobile-web-app-title">` avant un ajout *Sur l'écran d'accueil*. Entrées actives : `Suivi Nutrition & Quête` (`/nutrition`, accent `#10b981`), `DVDthèque Famille` (`/dvd`, accent `#f59e0b`) et `Sauvegardes` (`/backup`, accent `#38bdf8`, icône `DatabaseBackup`). |
| **Isolation des sous-apps** | `/nutrition`, `/dvd` et `/backup` sont totalement autonomes : **aucun lien, bouton ni redirection de retour vers `/` ni entre sous-apps**. Clés `localStorage` de `/nutrition` (`suivi_local_db_v1`, `suivi_active_profile_id`, `suivi_family_pin_unlocked`, `suivi_meal_draft_v1_${profileId}` pour le brouillon de repas par profil avec TTL 12 h), clés dédiées de `/dvd` (`dvd_local_db_v1`, `dvd_active_member_id`) et horodatage de sauvegarde `/backup` (`portal_last_backup_at`). |
| **PWA & iOS** | Helper `src/lib/pwa.ts` (`createSubAppManifest`, `createManifestResponse`, `display: 'standalone'`). Manifest minimal global `src/app/manifest.ts` pour `/` (`id: '/'`, `start_url: '/'`, `scope: '/'`, `short_name: 'Famille'`). Sous-app `/nutrition` : `src/app/nutrition/layout.tsx` (`manifest: '/nutrition/manifest.webmanifest'`, `appleWebApp` `title: 'Nutrition'`), `src/app/nutrition/manifest.webmanifest/route.ts` et réaffirmation dans `src/app/nutrition/page.tsx`. Sous-app `/dvd` : `src/app/dvd/layout.tsx` (`title: 'DVDthèque Famille'`, `manifest: '/dvd/manifest.webmanifest'`, `appleWebApp` `capable: true`, `title: 'DVDthèque'`, `statusBarStyle: 'black-translucent'`), `src/app/dvd/manifest.webmanifest/route.ts` (`id: '/dvd'`, `start_url: '/dvd'`, `scope: '/dvd'`, `theme_color: '#09090b'`) et réaffirmation de `metadata.manifest` dans `src/app/dvd/page.tsx`. Sous-app `/backup` : `src/app/backup/layout.tsx` (`title: 'Sauvegardes Portail'`, `manifest: '/backup/manifest.webmanifest'`, `appleWebApp` `capable: true`, `title: 'Sauvegardes'`, `statusBarStyle: 'black-translucent'`), `src/app/backup/manifest.webmanifest/route.ts` (`id: '/backup'`, `start_url: '/backup'`, `scope: '/backup'`, `theme_color: '#09090b'`) et réaffirmation de `metadata.manifest` dans `src/app/backup/page.tsx`. `src/app/layout.tsx` ne conserve que le global (`globals.css`, viewport, fond `#09090b`, anti-zoom Safari iOS `font-size: 16px`, `PinGate`). Icônes SVG (`public/icon.svg`, `public/icon-maskable.svg` pour le portail / `/nutrition` / `/backup` ; icônes panda dédiées `public/dvd-icon.svg` et `public/dvd-icon-maskable.svg` pour `/dvd`), `inputMode` adapté et safe-area `pb-[calc(env(safe-area-inset-bottom)+1rem)]`. |
| **Design System & Thème** | Support complet **Clair / Sombre / Auto** (`darkMode: 'class'`, préférence `portal_theme` en `localStorage`, défaut `'system'`). Variables CSS sémantiques dans `src/app/globals.css` (`--bg-app` `#f4f4f5` / `#09090b`, `--bg-card` `#ffffff` / `#121216`, `--bg-surface`, `--border-subtle`, `--border-strong`, `--text-primary`, `--text-secondary`, `--text-muted`). Ombres légères en mode clair (`shadow-sm dark:shadow-none`). Script inline synchrone anti-FOUC dans `src/app/layout.tsx`, `ThemeProvider.tsx` écoutant `prefers-color-scheme` et les événements `storage`, mise à jour dynamique de `<meta name="theme-color">` (`#f4f4f5` / `#09090b`), sélecteur réutilisable `ThemeToggle.tsx` (`Clair` / `Sombre` / `Auto`). Contrastes renforcés en clair (boutons pastel, macros jaune/cyan, courbe `Poids` foncée et axes/tooltips Recharts). Coins `rounded-2xl` / `rounded-3xl`, barre basse flottante glassmorphism (`bg-white/85 dark:bg-[#121216]/85 backdrop-blur-md`). Anti-zoom Safari iOS (`font-size: 16px`). |
| **Dates locales** | Colonne `local_date` (`DATE`, format `YYYY-MM-DD`, fuseau local / repli `Europe/Zurich`) sur les repas, pesées et exclusions de jours afin d'éviter tout décalage UTC autour de minuit |
| **Accès famille (optionnel)** | Si `NEXT_PUBLIC_FAMILY_PIN` (4 chiffres) est défini, `PinGate` est monté globalement dans `src/app/layout.tsx` et protège `/` et `/nutrition` (ainsi que les futures sous-apps) avec une seule saisie mémorisée en `localStorage` (`suivi_family_pin_unlocked`). Sinon, l'application s'ouvre directement sans authentification bloquante |
| **Diagnostic Supabase** | `supabaseConfigError` (`src/lib/supabase.ts`) détecte immédiatement une clé secrète (`sb_secret_...`), une URL invalide ou une variable manquante. En cas d'erreur réseau/SQL/privilèges (`profiles` vide, droits manquants…), un écran dédié affiche le message exact, une checklist de vérification, un log `console.error` et un bouton **`Réessayer`** |

### Règles de périmètre strictes
- **8 macronutriments uniquement** (aucun micronutriment ni vitamine nulle part : DB, UI, types, prompt IA JSON) :
  - **Protéines (g)** — `#3b82f6` / `#38bdf8` (bleu)
  - **Calories (kcal)** — `#ef4444` (rouge)
  - **Glucides (g)** — `#22d3ee` (cyan)
  - **dont Sucres (g)** — `#f43f5e` (rose/rouge foncé) + attribut **`sugar_source`** (`natural` = 0 %, `mixed` = 50 %, `added` = 100 %) permettant de calculer **`added_sugars`** (sucres ajoutés estimés) pour le seuil OMS `< 10 %`
  - **Lipides (g)** — `#eab308` (jaune)
  - **dont Saturés (g)** — `#f97316` (orange, mis en avant explicitement sous `Lipides` dans toute l'application)
  - **Fibres (g)** — `#22c55e` (vert)
  - **Sel (g)** — `#a855f7` (violet)
- **Badges de précision** : `✓ Sûr` en vert émeraude (`#10b981`) et `Estimation` en violet (`#9333ea`).
- **Aucun onglet `Compléments`** (aucune table ni référence `supplements` / `supplement_logs`).
- **Aucune synchronisation Apple Santé** (saisie manuelle du poids uniquement dans `Réglages`).
- **Aucun nom de boss RPG** (paliers neutres de 1 kg : `Palier #1`, `Palier #2`, etc. de `7 700 kcal`).
- **Démarrage vierge** : les tables `foods` et `recipes` démarrent totalement vides (aucun aliment ni recette pré-rempli) ; seuls 2 profils génériques éditables (`Profil 1`, `Profil 2`) sont initialisés.

---

## 2. Multi-profils Famille (2 personnes)

Le tiroir latéral **`< Menu`** (en haut à gauche) permet de :
- **Basculer rapidement entre `Profil 1` et `Profil 2`** (choix mémorisé en `localStorage`, rappel discret du profil actif dans l'en-tête).
- **Basculer entre les 3 modules** : **Suivi Alimentaire** (accent `#10b981`), **Quête Déficit & Poids** (accent `#f97316`) et **Tendances** (accent `#38bdf8`).
- **Vérifier le mode de stockage actif** (`Supabase connecté` ou `Mode local (localStorage)`).
- **Choisir le thème d'affichage** (`Clair` / `Sombre` / `Auto`, composant `ThemeToggle`).

### Répartition des données
- **Partagées entre les 2 profils** :
  - Catalogue d'aliments (`foods`).
  - Recettes composées (`recipes` et `recipe_items`).
- **Séparées par `profile_id`** :
  - Repas enregistrés & historique (`meals` et `meal_items`) — y compris la recherche `search_past_meal_items` (aucun toggle `Moi / Famille`).
  - Journal des pesées manuelles (`weight_logs`).
  - Surcharges manuelles des jours de la Quête (`quest_day_settings`).
  - Paramètres physiologiques, objectifs de poids, **seuils de macronutriments** (`profiles.macro_targets`) et tous les calculs de la Quête.

---

## 3. Module 1 : Suivi Alimentaire (accent `#10b981`)

La barre basse flottante contient **5 onglets compacts** : `Repas` · `Bilan` · `Aliments` · `Recettes` · `Historique`.

### A. Onglet `Repas` (`src/components/nutrition/MealComposerTab.tsx`)
Permet de composer et d'enregistrer un repas (chaque boîte est habillée d'une teinte pastel complémentaire, d'un léger dégradé interne — fond relevé `#1c1c24` en mode sombre — et d'un halo coloré diffus compatible Clair & Sombre, sans `backdrop-blur` : `Date & Heure` ardoise `slate`, `Mon repas` orange `orange` avec boutons IA bleu ciel `sky` et violet `violet` à halo assorti, `Ajouter 1 aliment` turquoise `teal`, `Estimation du repas` ambre `amber`, et `Titre et commentaire` indigo `indigo`) :
1. **Date & Heure** : ligne horizontale compacte **sans labels texte visibles** regroupant le sélecteur `local_date` (extensible, peut être pré-rempli depuis le bouton `+ Ajouter un repas à cette date` du `Bilan`), le sélecteur d'heure compact (`HH:mm`), et le bouton vert circulaire de remise à l'heure actuelle (champs en `16px` anti-zoom Safari iOS).
2. **Carte `Mon repas`** :
   - **Import JSON multi-aliments d'un repas complet** (2 boutons pleine largeur à parts égales `grid-cols-2`, hauteur minimale `44px`, distincts des boutons IA du mode `Manuel`) :
     - **`Copier pour Gemini`** (bleu ciel pastel) : copie un prompt strict (`AI_MEAL_JSON_PROMPT`) demandant un objet JSON brut `{ "meal_name": "...", "items": [...] }` avec **uniquement** les 8 macronutriments (valeurs pour `100 g/ml` par défaut, `per_unit` uniquement si nécessaire), **règle d'estimation haute réaliste** (anti sous-estimation sur `quantity`, `calories`, `carbs`, `sugars`, `fat`, `saturated_fat`, `salt` ; prudente sur `protein`/`fiber`), `sugar_source`, `is_exact`, et **ligne conditionnelle d'huile de cuisson (15 g olive estimée)** uniquement pour les cuissons grasses non spécifiées.
     - **`Coller le repas`** (violet pastel) : lit le presse-papiers ou ouvre la modale de collage manuel (`font-size: 16px` anti-zoom Safari iOS), supprime d'éventuelles balises markdown ```` ```json ````, valide strictement chaque champ (`parseMealJsonImport`, cohérence `ref_basis`/`unit`, rejet explicite d'un JSON d'aliment unique), ignore `categories` si présent et défaut `sugar_source` à `'added'` et `is_exact` à `false`.
     - **Ajout à la suite & sans perte** : ajoute toujours les aliments importés à la suite du brouillon existant (jamais de remplacement, IDs locaux uniques, aucun lien `food_id`/`recipe_id`, jamais ajouté automatiquement au catalogue `foods` ni enregistré en base), conserve `Titre du repas` / `Note` / date / heure si déjà renseignés (remplit le titre uniquement s'il est vide), propage `is_exact = false` dès qu'un aliment importé est estimé, et préserve `baseQuantity` / `baseMacros` pour tout recalcul ultérieur au prorata.
   - Compteur d'éléments, **persistance locale du brouillon (`src/lib/mealDraft.ts`, clé `suivi_meal_draft_v1_${profileId}`, TTL 12 h, accès protégé par `hasBrowserStorage()`)** sauvegardant automatiquement `items` (avec `baseQuantity`, `baseMacros`, `sugar_source`, `is_exact`, `food_type`, `food_id`, `recipe_id`), `title`, `note`, `local_date` et `time` (sans écraser la date/heure d'origine à la restauration, sauf date explicitement pré-remplie depuis `Bilan`). Nettoyage automatique si vide, corrompu, expiré (> 12 h) ou après un **`Enregistrer le Repas`** réussi ; pastille discrète **`Brouillon restauré`** (~2,5 s) dans l'en-tête au chargement ou au changement de profil. **Bouton poubelle (`Trash2`)** à côté du badge `X élément(s)` (désactivé si le brouillon est vide) ouvrant `ConfirmDialog` (*« Vider le brouillon ? »*) pour tout effacer et remettre date/heure sur maintenant sans affecter les repas enregistrés. État vide dédié si aucun aliment n'est ajouté.
   - Chaque ligne affiche en haut le nom, un champ d'édition rapide de quantité en `16px` (supporte la virgule décimale française `,` et les saisies intermédiaires `""`/`"15,"` sans perte d'ancre grâce à `updateDraftItemQuantity`), un **bouton crayon `Éditer macros`** (modale `EditItemMacrosModal.tsx`) et un bouton de suppression (sans pastilles `✓ Sûr`, `Estimation` ni `Sucre`), puis en dessous sur toute la largeur une **ligne unique compacte de macros colorées** (`kcal · P · G · L · Sat.`, avec `flex-wrap` de secours sur très petit écran).
   - **Édition directe des 8 macronutriments (`EditItemMacrosModal.tsx`)** : en-tête minimaliste avec croix `×`, blocage du scroll arrière (`document.body` + `overscroll-contain`), **2 gros boutons IA 50/50** en haut (**`Copier pour Gemini`** ambre pastel / **`Coller l'aliment`** indigo pastel, `min-h-[48px]`, import JSON ciblé 11 clés, conversion silencieuse `'liquid'` → `'drink'`, contrôle de compatibilité `ref_basis` / unité) avec snapshot **`Annuler le collage`**, suppression du sélecteur `Sûr`/`Estimation` (**`is_exact = true`** forcé à l'enregistrement), champs dans l'ordre (`Nom de l'aliment`, `Quantité` + unité sur 1 ligne, case **`Recalculer au prorata`** activée par défaut avec garde-fou sur changement d'unité `{g, ml}` ↔ `{unité, portion}`, **`Origine`** sur 1 ligne `Naturel | Mixte | Ajouté`), accordéon **`Macronutriments & détails`** **ouvert par défaut** (badge `Solide`/`Liquide`, pastille `✓ Rempli` ~2,5 s après collage JSON, résumé compact des 8 macros quand replié, toggle `Solide`/`Boisson`, aperçu `Réf. / 100 g` et grille des 8 macros), et **footer fixe *sticky*** (`Annuler` / `Enregistrer`, `min-h-[48px]`, safe-area iOS). Retourne `food_type`, `baseQuantity` et `baseMacros` à l'appelant pour garantir la continuité avec le champ quantité rapide.
   - **Recalcul sans perte** : `applyManualMacroEdit`, `updateDraftItemQuantity`, `resolveItemMacroAnchor` et `rescaleItemMacros` conservent `baseQuantity` et `baseMacros` afin que vider un champ (`0`) ou modifier une macro puis ajuster la quantité recalcule toujours au prorata exact.
3. **Carte `Ajouter 1 aliment`** — sélecteur de source à 3 modes (tout ajout depuis **`Catalogue`** ou **`Manuel`**, y compris après `Coller & Remplir JSON`, est enregistré systématiquement avec `is_exact = true`) :
   - **`Catalogue`** (aliments et recettes partagés) :
     - Recherche instantanée (`Rechercher un aliment ou une recette...`, `16px`, bouton **`×`** pour effacer en 1 tap, sans pills de filtres catégories). La barre de recherche reste toujours visible en haut ; modifier son texte ou cliquer sur son **`×`** pendant qu'un élément est sélectionné désélectionne automatiquement cet élément pour réafficher la liste filtrée.
     - **Aucun scroll interne et plafond strict à 7 éléments** (`.slice(0, 7)`).
     - **Tri par défaut (recherche vide)** : les 7 derniers aliments/recettes consommés par le **profil actif uniquement** (via la RPC existante `search_past_meal_items(profileId, '', 50)` rafraîchie après chaque repas enregistré), complétés si besoin par les éléments jamais consommés triés par date de création/modification décroissante (`updated_at ?? created_at` pour les recettes, `created_at` pour les aliments).
     - **Recherche multi-mots tolérante (`src/lib/nutritionSearch.ts`) & tri par pertinence** : recherche centralisée insensible à la casse, aux accents, aux ligatures (`œ`/`æ`), aux séparateurs (`-`, `_`, `'`, `’`, `,`, `(`, `)`, `/`, `.`), à l'ordre des mots et au `s` final (mots > 2 lettres ; `yogourt migros` → `Yogourt mangue - Migros`, `boeuf`/`oeuf` → `Bœuf`/`Œuf`, `pommes` ↔ `Pomme`, `creme fraiche` → `Crème fraîche`). Tous les tokens doivent être présents, classés par score (`100` égalité exacte normalisée, `80` préfixe de la requête complète, `60` tous les tokens en préfixes de mots, `40` contenus ailleurs), départagés par `last_consumed_at` décroissant puis date catalogue décroissante puis ordre alphabétique `fr`. Si `totalMatches > 7` en recherche, une ligne discrète **`7 sur X résultats — affine ta recherche`** s'affiche en bas.
     - Liste allégée : petite icône discrète (`Apple` verte pour un aliment, `BookOpen` ambre pour une recette), **titre complet** sans troncature (`break-words`), texte de **portion par défaut** entre crochets (`[250ml · 1 canette]`, `[30g]`) si renseigné (pré-remplissage automatique via `getDefaultQuantityForFood(food)` et calcul au prorata dans le panneau de validation), et icône crayon d'édition rapide alignée à droite pour les aliments. Aucune ligne de macros ni base `/100g` ou `/unité`.
     - **Bandeau de sélection / ajout** : dès qu'un aliment ou une recette est sélectionné(e), la liste (ainsi que la ligne `7 sur X résultats`) est **masquée** et le panneau de validation s'affiche **à sa place**, directement sous la barre de recherche. Il conserve le bouton croix **`×`** à gauche pour désélectionner (réaffiche immédiatement la liste sans vider la recherche), le nom complet (`break-words`), la portion par défaut entre crochets si renseignée (`formatFoodDefaultBadge`), et donne le **focus automatique** (avec sélection du texte) au champ quantité (`16px`). Au clic sur **`+ Ajouter l'aliment au repas`** : ajout immédiat, désélection de l'élément (réaffichage de la liste sans vider la barre de recherche) et confirmation émeraude en place **`✓ [Nom] ([quantité] [unité]) ajouté à Mon repas`** pendant ~2,5 s (immédiatement remplacée dès qu'un autre élément est sélectionné).
     - État vide avec raccourcis vers `Ouvrir Aliments`, `Aller à Manuel` et `Ouvrir Recettes`.
     - Édition rapide d'un aliment partagé via l'icône crayon (modale `EditFoodModal` / `FoodFormModal`, avec cases optionnelles de mise à jour en cascade).
     - Pour une **recette** : choix de la quantité en `portion` ou en `g` / `ml` (si un poids total est renseigné), plus option **« Décomposer les ingrédients »** pour insérer chaque ingrédient individuellement et ajuster un dosage.
   - **`Manuel`** (saisie libre) :
     - **En haut — 2 boutons IA 50/50** (`min-h-[48px]`, `rounded-xl`, distincts de `Mon repas`) :
       - **`Copier pour Gemini`** (ambre pastel) : copie un prompt strict demandant **uniquement** un objet JSON de 15 clés (`name`, `food_type` strictement `solid`/`drink`, `ref_basis`, `sugar_source`, `categories`, `default_quantity`, `default_label`, et les 8 macronutriments).
       - **`Coller l'aliment`** (indigo pastel) : lit le presse-papiers (ou ouvre une modale de collage manuel en `16px` si le navigateur refuse l'accès), supprime d'éventuelles balises markdown ```` ```json ````, normalise `'liquid'` → `'drink'` silencieusement, valide les types/nombres `>= 0` (`default_quantity > 0` si non `null`, rétrocompatible avec les anciens JSON 12/13 clés), pré-remplit la quantité courante si `default_quantity` est renseignée et remplit automatiquement le formulaire.
     - **Champs essentiels toujours visibles** : `Nom de l'aliment` (`16px`), `Quantité consommée` + unité (`g`, `ml`, `unité`, `16px`) sur une seule ligne, et sélecteur **`Origine`** sur une ligne (`Naturel` | `Mixte` | `Ajouté`, mode `inline` sans texte descriptif ni pourcentages).
     - **Accordéon `Détails & macros manuels` (fermé par défaut)** : en-tête affichant la mini-pastille **`Solide`** / **`Liquide`**, une pastille verte **`✓ Rempli`** pendant ~2,5 s après un collage JSON réussi, et l'aperçu en direct au prorata (**`X kcal`** · `Prot. · Gluc. · Lip.`). Contenu déplié : toggle `Solide (g)` / `Boisson (ml)`, `Base de référence` (`100g/ml` vs `1 Unité`), grille 2 colonnes des **8 macronutriments** (sans boutons IA dupliqués), encart **`APPORTS TOTAUX CALCULÉS AU PRO RATA`**, et case optionnelle `Enregistrer aussi dans le catalogue partagé` tout en bas (**décochée par défaut**, y compris après un collage JSON ; déplie les pills de catégories + **`Quantité par défaut`** et **`Mini-label portion`** si cochée).
     - **En bas** : bouton vert **`+ Ajouter l'aliment au repas`** (force `is_exact = true`).
   - **`Historique`** (copie rapide d'entrées passées du **profil actif uniquement**) :
     - Sous-mode **`Aliments passés`** : appel à la RPC dédupliquée `search_past_meal_items` filtrée côté client avec `matchesAllTokens` (`src/lib/nutritionSearch.ts`, tolérante accents/ligatures/séparateurs/ordre/pluriel, tri chronologique décroissant conservé, jusqu'à 50 entrées affichées) avec 2 actions :
       - **`+ Ajouter`** : copie en 1 tap dans le repas courant.
       - **`Copier en libre`** : bascule sur `Manuel` et pré-remplit nom, type, quantité, unité, exactitude et les **8 macronutriments normalisés** (`/100g` ou `/100ml` pour `g`/`ml`, `/1 unité` sinon, avec garde-fou anti-division par zéro si `quantity <= 0`).
     - Sous-mode **`Repas complets`** : filtre avec `matchesAllTokens` sur titre, note et noms d'aliments contenus (tri chronologique décroissant conservé) et charge tout un repas passé dans le compositeur courant pour ajustement avant enregistrement.
4. **Accordéon `Estimation du repas` (fermé par défaut)** :
   - **En-tête cliquable** toujours visible : titre `Estimation du repas` à gauche, résumé compact sur une ligne `avant → après / socle kcal` (ou simplement `total repas kcal` si aucun socle n'est défini) et chevron pivotant à droite.
   - **Contenu déplié** : rappel du bilan calorique du jour (calories **avant** le repas, **ce repas**, total **après** le repas, et `reste Z kcal` ou `+Z kcal de surplus` si profil configuré) + grille des **8 macronutriments du repas** (`Protéines`, `Calories`, `Glucides`, `dont Sucres` + `added_sugars`, `Lipides`, `dont Saturés`, `Fibres`, `Sel`).
5. **Cadre séparé `Titre et commentaire`** : carte dédiée contenant les champs optionnels `Titre du repas` (auto-généré si vide) et `Note / Commentaire` (en `16px` anti-zoom Safari iOS).
6. **Bouton d'enregistrement** : bouton principal vert **`Enregistrer le Repas`** en bas de l'écran (le bouton secondaire `Enregistrer aussi comme recette` n'est plus affiché dans cet onglet ; la création de recette depuis un repas reste disponible depuis `Historique` et `Recettes`).

### B. Onglet `Bilan` (`src/components/nutrition/DailySummaryTab.tsx`)
Permet de consulter les **8 macronutriments jour par jour** avec jauges horizontales vert/rouge adaptatives et seuils configurables par profil (**sans** aucune interaction avec `quest_day_settings` ni bouton/toggle « Ignorer ce jour ») :
1. **Barre de navigation par jour (sticky en haut)** :
   - Flèche `←` (jour précédent) et flèche `→` (jour suivant, désactivée sur aujourd'hui).
   - Date centrée en français (`Aujourd'hui · mar. 22 déc.`, `Hier · lun. 21 déc.` ou `dim. 20 déc. 2026`) cliquable pour ouvrir le sélecteur natif `<input type="date" max={today}>`.
   - Bouton engrenage (`Settings`) tout à droite ouvrant `MacroTargetsModal.tsx`.
   - Badge de précision du jour (`✓ Sûr` en `#10b981` ou `Estimation` en `#9333ea` si au moins un repas ou aliment du jour a `is_exact === false`) et pill **`Revenir à aujourd'hui`** sur les jours passés.
2. **Bandeau discret profil incomplet** : affiché si au moins un seuil automatique dépend de `Socle(D)` ou `weight(D)` manquant, avec raccourcis vers **`Quête → Réglages`** et **`Seuils personnalisés`**.
3. **Carte principale `Calories` (`#ef4444`)** : valeur `x / max kcal` (ou `x / min+` / `x`), plage `min – max` en sous-texte si les deux bornes existent, jauge adaptative vert/rouge, sous-texte `Reste X kcal` / `+X kcal de surplus` et compteur `X repas`.
4. **Barre de répartition énergétique P / G / L** : calculée avec `4 / 4 / 9 kcal/g` (`computeEnergyDistribution`, protégée contre `0 kcal`, sommant exactement à `100 %`), fine barre empilée colorée (`#3b82f6` / `#22d3ee` / `#eab308`) et légende `P XX% · G XX% · L XX%`.
5. **Cartes des 7 autres macronutriments** :
   - **Protéines** (`#38bdf8`).
   - **Glucides** (`#22d3ee`) avec sous-section / sous-jauge **dont Sucres** (`#f43f5e`).
   - **Lipides** (`#eab308`) avec sous-section / sous-jauge **dont Saturés** (`#f97316`).
   - **Fibres** (`#22c55e`) et **Sel** (`#a855f7`) en grille 2 colonnes compacte.
6. **Seuils automatiques vs personnalisés & logique des jauges (`src/lib/macroTargets.ts`)** :
   - **Seuils automatiques (`isAuto === true`)** calculés pour la date `D` à partir de `Socle(D)` et `weight(D)` historiques (via `calculateDailyBaseline` et `getWeightForDate` de `src/lib/quest.ts`) :
     - `Calories` : `min: null`, `max: Socle(D)`.
     - `Protéines` : `min: Math.round(0,8 × weight(D))` (OMS), `max: null`.
     - `Glucides` : `40–55 %` des kcal (`min` et `max`).
     - `dont Sucres` : `min: null`, `max: < 10 %` des kcal (OMS) — **jauge évaluée sur les sucres ajoutés estimés (`added_sugars`)**, avec sous-texte `Total : X g · Ajoutés est. : Y g`.
     - `Lipides` : `20–35 %` des kcal (`min` et `max`).
     - `dont Saturés` : `min: null`, `max: < 10 %` des kcal (OMS).
     - `Fibres` : `min: 25 g`, `max: null` (OMS / EFSA).
     - `Sel` : `min: null`, `max: 5 g` (OMS).
   - **Modale `MacroTargetsModal.tsx`** : pour chacun des 8 macronutriments, toggle **`Automatique`** (lecture seule de la valeur calculée) ou champs **`Min (optionnel)`** / **`Max (optionnel)`** (`inputMode="decimal"`, virgule `,` acceptée, `font-size: 16px`, validation douce `>= 0` et `min <= max`). Sauvegarde via `updateProfileMacroTargets` dans `profiles.macro_targets` (Supabase ou fallback `localStorage`).
   - **Jauges adaptatives (`evaluateMacroGauge(value, min, max)`)** :
     - `both` (`min` + `max`) : zone rouge avant `min`, zone verte entre `min` et `max`, zone rouge après `max` (échelle `0` à `max × 1,35`), curseur net borné `0..100 %`.
     - `max_only` (`max` seul) : barre verte tant que `x ≤ max`, rouge si `x > max`.
     - `min_only` (`min` seul) : barre rouge tant que `x < min`, verte dès `x ≥ min`.
     - `none` (aucune borne) : valeur seule, sans barre rouge/verte.
7. **Liste des repas du jour (accordéon compact)** : chargée par `getMealsByDate(profileId, localDate)` (triée par `consumed_at ASC`, repas vides sans `meal_items` ignorés). Au tap, déplie les aliments + bouton crayon ouvrant `EditMealModal.tsx` (avec rechargement immédiat du `Bilan` et rafraîchissement global de la Quête). État vide dédié avec bouton vert **`+ Ajouter un repas à cette date`**.

### C. Onglet `Aliments` (`src/components/nutrition/FoodsTab.tsx`)
Gestion complète du catalogue partagé (`foods`) :
1. **En-tête** : titre `Catalogue d'Aliments` seul sur sa ligne en haut (sans pastille compteur), suivi juste en dessous du bouton principal vert émeraude **`+ Nouvel aliment`** pleine largeur (`min-h-[48px]`, `rounded-xl`, `font-semibold`, `text-base`) et d'un espacement confortable avant la recherche et les filtres.
2. **Recherche, filtres et tri** (fonction pure `filterAndSortFoods`) :
   - Recherche instantanée par nom (`16px`) via `matchesAllTokens` (`src/lib/nutritionSearch.ts`, insensible aux accents, ligatures `œ`/`æ`, séparateurs, ordre des mots et `s` final), tout en conservant strictement le tri sélectionné par l'utilisateur (sans tri par pertinence forcé).
   - Rangée unique compacte : segmented control **`Tous`** | **`Solide`** | **`Liquide`**, sélecteur de tri (`A → Z`, `Plus récents`, `Kcal ↑`, `Kcal ↓`, `Protéines ↓`) et **bouton icône Filtre** (`SlidersHorizontal`) à droite affichant/masquant les pills de catégories (`Tous`, `Protéiné`, `Plaisir Solide`, `Plaisir Boisson`, `Repas`, fermées par défaut, état actif émeraude si une catégorie est filtrée).
3. **Affichage & État vide** :
   - Catalogue vide : boutons **`+ Créer un premier aliment`** et **`Coller un JSON`** (parse directement le presse-papiers et pré-remplit la modale).
   - **Petites cartes individuelles aérées** (empilées avec `space-y-3`, coins `rounded-2xl`, `px-4 py-3.5`, bordure subtile et ombre légère, sans accordéon ni bouton Dupliquer) :
     - **Ligne 1** : nom complet (`break-words`) + portion par défaut entre crochets si renseignée (`[120g · 1 banane]`), et à droite actions espacées (`gap-2`) : bouton **`+ Repas`** vert pastel léger (`bg-emerald-50 border-emerald-200/80 text-emerald-700` en clair, `emerald-500/15` en sombre, `px-3 py-1.5 rounded-xl`) + icônes discrètes **crayon** (modifier) et **poubelle** (supprimer avec `ConfirmDialog`) avec zone de tap `p-1.5 rounded-lg`.
     - **Ligne 2** (espacée de `mt-2`) : résumé compact sur toute la largeur en couleurs sémantiques (`kcal · P · G (suc.) · L (sat.) · /100g|/100ml|/unité`, `flex-wrap` de secours et `leading-relaxed`).
4. **Actions** (modale réutilisable `FoodFormModal.tsx`) :
   - **Ergonomie (Création & Modification)** : en-tête minimaliste avec croix `×`, blocage du scroll arrière (`document.body` + `overscroll-contain`), 2 boutons IA 50/50 en haut (**`Copier pour Gemini`** ambre pastel / **`Coller l'aliment`** indigo pastel, `min-h-[48px]`) avec snapshot **`Annuler le collage`**, champs dans l'ordre (`Nom de l'aliment`, `Portion par défaut`, **`Origine`** sur 1 ligne `Naturel | Mixte | Ajouté`, catégories), accordéon **`Macronutriments & détails`** fermé par défaut (badges `Solide`/`Liquide`, `Pour 100`/`Par unité`, pastille `✓ Rempli` ~2,5 s après collage JSON, aperçu compact des **8 macros**), et **footer fixe *sticky*** (`Annuler` / `Créer` ou `Enregistrer`, `min-h-[48px]`, safe-area iOS).
   - **Portion par défaut** : champs `Quantité par défaut` (`inputMode="decimal"`, strictement `> 0` si renseigné, suffixe dynamique `ml`/`g`/`unité`) et `Mini-label portion` (max 40 caractères, ex. `1 canette`, désactivé si quantité vide) avec aperçu en direct `Affichage catalogue : [...]` et auto-remplissage JSON (15 clés).
   - **`+ Repas`** : bascule vers `Repas` avec l'aliment présélectionné en mode `Catalogue` (quantité pré-remplie via `getDefaultQuantityForFood`).
   - **`Modifier`** : édite la fiche dans `foods`. Si des éléments liés existent pour ce `food_id`, 2 cases à cocher optionnelles **décochées par défaut** s'affichent :
     1. `Mettre à jour les entrées passées (X)` — recalcule uniquement les `meal_items` du **profil actif** (jamais ceux de l'autre profil).
     2. `Mettre à jour aussi les recettes partagées liées (Y)` — recalcule les `recipe_items` liés.
     - Recalcul sécurisé au prorata (`per_100` ↔ `g`/`ml`, `per_unit` ↔ `unité`) : ne modifie **jamais** `name` ni `quantity` des lignes historiques ; toute ligne d'unité incompatible est **ignorée** et comptabilisée dans le toast récapitulatif (`X recalculées · Y ignorées (unité incompatible)`).
     - Bouton **`Supprimer du catalogue`** discret (rouge/rose pastel) placé en bas du contenu scrollable (au-dessus du footer fixe) avec `ConfirmDialog`.
   - **`Supprimer`** : suppression avec confirmation (`ConfirmDialog`) ; les repas et recettes existants conservent leurs données (`food_id` passe à `NULL`).

### D. Onglet `Recettes` (`src/components/nutrition/RecipesTab.tsx`)
Création et réutilisation de recettes composées partagées entre les 2 profils :
1. **Liste des recettes** : recherche tolérante via `matchesAllTokens` (`src/lib/nutritionSearch.ts`, nom, note et noms d'ingrédients), filtres catégories, badge `✓ Sûr` (si tous les ingrédients sont exacts) ou `Estimation (X/N estimés)` (si au moins 1 ingrédient est estimé), nombre d'ingrédients, nombre de portions, macros **par portion**, **totales** et **`/100g ou 100ml`** (si poids total défini).
2. **Actions** : `Ajouter à un repas` (présélectionne la recette dans `Repas`), `Modifier`, `Dupliquer`, `Supprimer` (avec confirmation).
3. **Créateur / Éditeur de Recette** :
   - Nom, catégories, note optionnelle, toggle `Solide` / `Liquide`.
   - **Portionnement avec garde-fous** : nombre de portions (décimales acceptées, strictement `> 0`) et poids total cuit/final optionnel (strictement `> 0` si renseigné, empêchant tout `NaN` / `Infinity`) avec bouton rapide **`Utiliser la somme`** des ingrédients en `g`/`ml`.
   - **3 sources d'ingrédients combinables dans la même recette** : `Catalogue` (aliment partagé, filtré par `matchesAllTokens` et trié par pertinence `getSearchRelevanceScore`), `Historique` (entrée passée dédupliquée filtrée par `matchesAllTokens` en ordre chronologique décroissant avec `+ Ajouter` et **`Copier en libre`**, ou import en 1 clic de tous les ingrédients d'un repas complet filtré sur titre/note/aliments), `Manuel / Est.` (avec outils IA JSON).
   - Chaque ingrédient conserve son badge d'origine (`Catalogue`, `Historique`, `Manuel`) et son badge `✓ Sûr` / `Estimation`, avec quantité ajustable, **bouton crayon `Éditer macros`** (modale `EditItemMacrosModal`, pour cette recette uniquement) et suppression.
   - **Synthèse en direct (3 vues)** : `Par portion` · `Total recette` · `Pour 100g / 100ml` (si poids renseigné).
   - **Immutabilité de l'historique** : modifier ou supprimer une recette ne modifie jamais les repas déjà enregistrés dans `meal_items`.

### E. Onglet `Historique` (`src/components/nutrition/MealHistoryTab.tsx`)
- Repas du profil actif groupés par `local_date` (en-têtes en français long, ex. `vendredi 18 décembre 2026`) avec total calorique de la journée.
- Chaque carte affiche : heure en vert, titre, badge `✓ Sûr` ou `Estimation`, résumé macros et section `ALIMENTS DU REPAS (N)`.
- **Actions par repas** :
  - **Copier** (menu rapide à 4 options) : *Copier à aujourd'hui (maintenant)*, *Copier vers une date/heure au choix*, *Charger dans « Repas » pour ajuster*, et ***Copier en JSON (format repas)*** (`src/lib/jsonExport.ts`, `buildMealJsonExport` : normalisé `/100g`, `/100ml` ou `/1 unité`, 8 macros uniquement, directement réimportable via **`Coller le repas`**).
  - **Enregistrer en recette** : ouvre l'éditeur de recette pré-rempli avec les aliments du repas.
  - **Modifier (crayon)** : ouvre la modale plein écran **`Modifier le Repas`** (`EditMealModal.tsx`) — édition date/heure/titre/exactitude, synthèse recalculée en temps réel, modification quantité/unité/`Sûr`/`Approx.`, **bouton crayon `Éditer macros`** (`EditItemMacrosModal`) ou suppression d'aliments, bloc cyan d'ajout d'aliment supplémentaire (`Catalogue` filtré/trié par pertinence via `nutritionSearch.ts` / `Entrée Libre` / `Historique` filtré par `matchesAllTokens` en ordre chronologique décroissant avec `+ Ajouter` et **`Copier en libre`**), et bouton rouge de suppression du repas entier.
  - **Supprimer (corbeille)** : suppression avec confirmation.
- **Action rapide par aliment individuel** : icône `Copier` ouvrant 5 choix — *Ajouter au repas en cours*, ***Copier en libre (Manuel)***, *Ajouter au catalogue partagé* (normalisé `/100g` ou `/unité`), *Envoyer dans une nouvelle recette*, et ***Copier en JSON (format aliment)*** (`src/lib/jsonExport.ts`, `buildFoodJsonExport` : format 15 clés réimportable via **`Coller l'aliment`**).

---

## 4. Module 2 : Quête Déficit & Poids (accent `#f97316`)

La barre basse flottante contient **4 onglets** : `Quête` · `Paliers` · `Historique` · `Réglages`.

### A. Formules & Règles de calcul (`src/lib/quest.ts`)
- **Calcul historique du Socle Quotidien `Socle(D)`** : pour chaque date `D` entre `start_date` (J0) et aujourd'hui (incluse) :
  - **Poids en vigueur `weight(D)`** : dernier `weight_logs.weight_kg` du profil actif avec `local_date <= D` (trié par `local_date DESC, recorded_at DESC`) ; à défaut `start_weight_kg` (et en dernier repli `current_weight_kg`).
  - **Âge `age(D)`** : calculé à partir de `birth_date` à la date `D`.
  - **BMR(D) (Mifflin-St Jeor)** :
    - Homme : `10 × weight(D) + 6.25 × taille_cm − 5 × age(D) + 5`
    - Femme : `10 × weight(D) + 6.25 × taille_cm − 5 × age(D) − 161`
  - **`Socle(D)`** : `Math.round(BMR(D) × activity_factor)` (`activity_factor` par défaut : `1.2`).
  - Enregistrer une nouvelle pesée aujourd'hui met donc à jour le socle à partir d'aujourd'hui **sans modifier rétroactivement** le socle ni le déficit des jours déjà passés.
- **Équivalent graisse** : `7 700 kcal / kg` (`1 g ≈ 7.7 kcal`).
- **Delta Initial** : `(start_weight_kg − target_weight_kg) × 7 700`.
- **Déficit d'un jour compté** : `Socle(D) − calories_ingérées(D)` (négatif en cas de surplus).
- **Règles strictes anti-surcharge & anti-faux déficit** :
  - Les totaux journaliers entre `start_date` (J0) et aujourd'hui sont agrégés par **une seule RPC SQL** (`get_daily_calories`) groupée par `local_date`.
  - Un repas vide sans aucun `meal_items` n'est jamais compté comme un repas valide.
  - Un jour **passé** entre dans le cumul et `RYTHME MOYEN` **uniquement** si `meal_count > 0` **ET** `is_ignored = false`. Un jour passé vide ou ignoré vaut `0 kcal`.
  - **Aujourd'hui** : la jauge affiche le déficit en direct dès le réveil (even `0 repas`), et la journée entre dans le cumul et la moyenne dès le **1er repas enregistré** (diminuant ensuite en direct à chaque repas ajouté).
- **Rafraîchissement automatique** : les agrégats de la Quête se rechargent automatiquement à chaque création/modification/suppression/copie de repas, ajout de pesée ou mise à jour en cascade depuis `foods`.
- **Indicateurs dérivés** :
  - `Reste à perdre` = `Delta Initial − Déficit Cumulé Total`
  - `% accompli` = `(Déficit Cumulé Total / Delta Initial) × 100` (borné entre `0` et `100`)
  - `Poids estimé (par déficit)` = `start_weight_kg − (Déficit Cumulé Total / 7 700)`
  - `Niveau` = `Math.floor(Math.max(0, Déficit Cumulé Total) / 7 700) + 1`

### B. Onglet `Quête` (`src/components/quest/QuestOverviewTab.tsx`)
Si le profil physiologique ou l'objectif (`start_weight_kg > target_weight_kg`) est incomplet, un encart indique les champs manquants avec un raccourci vers `Réglages`. Sinon, 5 cartes s'affichent :
1. **Carte Niveau** : flamme verte, badge `NIV. X`, kilos de graisse perdus, et badge `POIDS ACTUEL`.
2. **Carte `CUMUL DEPUIS J0`** : jours comptés / totaux, déficit cumulé cyan (`+X kcal`), équivalent graisse orange (`−X g de gras pur`), encart `RYTHME MOYEN` (`/ jour compté`), équation `DELTA INITIAL − DÉFICIT GAGNÉ = RESTE À PERDRE`, barre de progression (`J0` → `% accompli` → `Cible`), et comparaison `Poids estimé (par déficit)` vs `Poids balance`.
3. **Carte `AUJOURD'HUI` (Déficit en direct)** :
   - Si le jour est marqué `Ignoré` → affiche `Jour ignoré (non compté)`.
   - Sinon (**même avec `0 repas enregistré`**) → affiche immédiatement le déficit en direct **`+Socle(aujourd'hui) − ingéré(aujourd'hui)`** (qui **rétrécit en temps réel** au fil des repas, puis passe en rouge/surplus si dépassé) + badge bleu grammes de gras (`−(déficit / 7.7) g`).
   - Jauge circulaire SVG (dégradé vert → jaune → orange → rouge, pleine en rouge en cas de surplus).
   - 2 sous-cartes `SOCLE QUOTIDIEN` (orange) et `INGÉRÉ AUJOURD'HUI` (vert, `X repas enregistrés`) + bouton rapide `Ignorer aujourd'hui` / `Recompter aujourd'hui`.
4. **Carte `PALIER EN COURS #X`** : palier neutre de 1 kg (`Palier #X (poids cible)`), barre violet/rose, `X kcal validés`, `X / 7 700 kcal restants`, et `Impact du jour` calculé depuis le déficit en direct d'aujourd'hui.
5. **Carte `REPAS DU SUIVI NUTRITIONNEL`** : liste des repas du jour provenant du Module 1 avec bouton `Actualiser`.

### C. Onglet `Paliers` (`src/components/quest/MilestonesTab.tsx`)
- Génère automatiquement les tranches neutres de 1 kg (`Palier #1`, `Palier #2`, ...) entre `start_weight_kg` et `target_weight_kg`.
- Chaque palier affiche son poids cible, sa jauge sur `7 700 kcal` et son statut (`Atteint`, `En cours`, `À venir`).

### D. Onglet `Historique` (`src/components/quest/QuestHistoryTab.tsx`)
- Bandeau récapitulatif : `X jours comptés · Y jours vides · Z jours ignorés`.
- Liste du jour le plus récent jusqu'à J0 : date, nombre de repas, badge violet **`Estimation`** (si au moins un repas/aliment du jour est marqué estimé via `has_estimation`), **`Socle(D)` avec poids utilisé en sous-texte discret** (ex. `104 kg`), `Ingéré`, `Déficit` (`—` si vide ou ignoré), `Cumul`, et poids pesé ce jour (si présent).
- **Toggle `Compter` / `Ignorer`** sur chaque jour (persisté dans `quest_day_settings`, avec note/raison optionnelle) : tout changement recalcule instantanément les cumuls, moyennes, restes et paliers.

### E. Onglet `Réglages` (`src/components/quest/QuestSettingsTab.tsx`)
1. **Objectifs de poids** : `Poids de départ (J0)` et `Poids objectif` avec boutons rapides `−1 kg`, `−0.1 kg`, `+0.1 kg`, `+1 kg` et aperçu `DELTA À PERDRE` / `DELTA CALORIES (7 700/kg)`.
2. **Date de départ (J0)** : sélecteur de date + raccourcis `Aujourd'hui`, `Hier`, `−7 jours`, `−14 jours`.
3. **Poids actuel (saisie manuelle uniquement)** : affichage du dernier relevé, champ numérique et bouton cyan `Appliquer` (ajoute une entrée dans `weight_logs`, met à jour `profiles.current_weight_kg` et rafraîchit immédiatement la Quête).
4. **Paramètres physiologiques** : nom du profil, sexe (`Homme` / `Femme`), taille (cm), date de naissance (âge affiché en direct), facteur d'activité (défaut `1.2`).
5. **Encart récapitulatif Mifflin-St Jeor** : formule affichée en clair, `BMR (Repos strict)` en bleu et `Socle Quotidien` en orange.
6. **Bouton `Recalculer et synchroniser tout`** : sauvegarde le profil et recharge tous les indicateurs de la Quête.
7. **Sauvegarde & Restauration (JSON)** : exporte ou restaure l'intégralité des 8 tables (`exportAllData` / `importAllData`) dans un fichier `.json`, avec validation du format et dialogue de confirmation avant écrasement (compatible Supabase et `localStorage`).

---

## 5. Module 3 : Tendances & Statistiques (accent `#38bdf8`)

Accessible depuis le tiroir latéral **`< Menu` → `Tendances`**. La barre basse flottante contient **2 onglets** : `Déficit` · `Macros & Poids`.

### Stratégie de cache & pagination paresseuse (Supabase gratuit)
- À l'ouverture du Module 3 pour un `profile_id` donné, **1 seul appel réseau** (`getDailyMacros(profileId, today - 365j, today)`) charge l'année écoulée en réutilisant `weight_logs` et `quest_day_settings` déjà en mémoire.
- Les données sont mises en cache en mémoire par `profile_id` (`Map<profileId, CachedProfileTrends>`).
- **0 appel réseau** lors du passage `Déficit ↔ Macros & Poids`, du changement d'échelle (`S | M | 6M | A`), du toggle `Total | Moy./jour`, du scroll horizontal ou de l'activation/désactivation d'une courbe.
- Invalidation automatique uniquement après une mutation (repas, pesée, jour ignoré, `macro_targets`, cascade `foods`, import JSON) ou via le bouton manuel discret d'actualisation (`RefreshCw`).
- **Pagination paresseuse** : scroller jusqu'au bord gauche charge le bloc précédent de 365 jours (plafond 5 ans) et le fusionne dans le cache sans perte de position visuelle.

### Logique pure d'agrégation & normalisation (`src/lib/stats.ts`)
- **Exclusion stricte** : un jour `D` est valide uniquement si `meal_count > 0` **ET** `is_ignored !== true`. Les jours vides ou ignorés ne sont jamais inclus dans les sommes, moyennes ou faux déficits.
- **4 échelles temporelles** : `S` (7 jours, 1 point/jour), `M` (30 jours, 1 point/jour), `6M` (semaines ISO lundi → dimanche), `A` (mois `YYYY-MM`).
  - `Déficit` : `Socle(D) − calories(D)`, affiché en `Total` ou `Moy./jour` compté.
  - `Macros` : toujours **moyenne par jour valide** (pour ne pas biaiser une semaine/un mois incomplet).
  - `Poids (kg)` : dernier `weight_logs.weight_kg` connu sur la période (jamais remplacé par `0`).
- **Normalisation multi-macros indice 100** :
  - **1 macro sélectionné** : vraies unités (`kcal` ou `g`) + zone verte (`min–max`) ou ligne seuil (`min` / `max`) issue de `macro_targets` / `src/lib/macroTargets.ts`.
  - **2+ macros sélectionnés** : indice 100 centré sur la norme (`min = 80`, `centre = 100`, `max = 120`, bande verte commune `80–120` ; ou `(valeur / max) × 100` / `(valeur / min) × 100` si une seule borne ; fallback `(valeur / moyenne_période) × 100` sans seuil).

### A. Onglet `Déficit` (`src/components/trends/DeficitTrendsTab.tsx`)
- Sélecteur segmenté **`S | M | 6M | A`** + toggle **`Total | Moy./jour`**.
- **Bandeau KPI** : moyenne par jour compté (`+X kcal/j` vert / `−X kcal/j` rouge), total sur la période + équivalent gras (`÷ 7,7 g`), ratio `X/Y j comptés`.
- **Graphique barres scrollable horizontalement (style Apple Santé)** : axe Y fixe à gauche, barres vertes (`#10b981`) pour déficit ≥ 0 et rouges (`#ef4444`) pour surplus < 0, ligne `0` marquée, positionné tout à droite par défaut.
- **Interaction au tap / tooltip** : date/semaine/mois, déficit total, moyenne/jour, `X/Y j comptés`, et pastille violette `Estimation` si `has_estimation === true`.

### B. Onglet `Macros & Poids` (`src/components/trends/MacrosWeightTrendsTab.tsx`)
- Sélecteur segmenté **`S | M | 6M | A`** + pills scrollables horizontalement pour **`Calories`**, **`Protéines`**, **`Glucides`**, **`Sucres totaux`**, **`Sucres ajoutés (est.)`** *(seuil OMS `< 10 %`)*, **`Lipides`**, **`dont Saturés`**, **`Fibres`**, **`Sel`** + pill **`Poids (kg)`** (ligne pointillée blanche). État initial par défaut : **`Calories` + `Poids (kg)`**.
- Badge discret du mode actif : `Valeurs réelles` (1 macro) ou `Normalisé (norme = 100)` (2+ macros).
- **Graphique courbes scrollable horizontalement** : axe Y macros fixe à gauche, axe Y poids (`kg`) fixe à droite (affiché uniquement si `Poids` est actif), jours vides/ignorés reliés en pointillés discrets (`connectNulls`) sans chuter à `0`, zone verte `ReferenceArea` pour la fourchette cible.
- **Tooltip tactile & carte détail au tap** : affiche toujours les **vraies valeurs avec unités** (`kcal`, `g`, `kg`), `X/Y j comptés` et badge violet `Estimation` si applicable.

---

## 6. Structure de la base de données (`supabase/schema.sql`)

### Diagramme relationnel (ER)

```mermaid
erDiagram
    profiles ||--o{ meals : "possède (CASCADE)"
    profiles ||--o{ weight_logs : "enregistre (CASCADE)"
    profiles ||--o{ quest_day_settings : "configure (CASCADE)"
    meals ||--o{ meal_items : "contient (CASCADE)"
    recipes ||--o{ recipe_items : "compose (CASCADE)"
    foods |o--o{ recipe_items : "source (SET NULL)"
    foods |o--o{ meal_items : "source (SET NULL)"
    recipes |o--o{ meal_items : "source (SET NULL)"

    profiles {
        uuid id PK
        text name
        text sex
        numeric height_cm
        date birth_date
        numeric current_weight_kg
        numeric activity_factor
        numeric start_weight_kg
        numeric target_weight_kg
        date start_date
        jsonb macro_targets
        timestamptz created_at
    }
    foods {
        uuid id PK
        text name
        text food_type
        text_array categories
        text ref_basis
        text sugar_source
        numeric default_quantity
        text default_label
        numeric protein
        numeric calories
        numeric carbs
        numeric sugars
        numeric fat
        numeric saturated_fat
        numeric fiber
        numeric salt
        timestamptz created_at
    }
    recipes {
        uuid id PK
        text name
        text_array categories
        numeric servings
        numeric total_weight_g
        boolean is_liquid
        text note
        timestamptz created_at
        timestamptz updated_at
    }
    recipe_items {
        uuid id PK
        uuid recipe_id FK
        uuid food_id FK
        text source_type
        text name
        text food_type
        numeric quantity
        text unit
        boolean is_exact
        numeric protein
        numeric calories
        numeric carbs
        numeric sugars
        numeric fat
        numeric saturated_fat
        numeric fiber
        numeric salt
    }
    meals {
        uuid id PK
        uuid profile_id FK
        text title
        timestamptz consumed_at
        date local_date
        boolean is_exact
        text note
        timestamptz created_at
    }
    meal_items {
        uuid id PK
        uuid meal_id FK
        uuid food_id FK
        uuid recipe_id FK
        text name
        text food_type
        numeric quantity
        text unit
        boolean is_exact
        numeric protein
        numeric calories
        numeric carbs
        numeric sugars
        numeric fat
        numeric saturated_fat
        numeric fiber
        numeric salt
    }
    weight_logs {
        uuid id PK
        uuid profile_id FK
        numeric weight_kg
        date local_date
        timestamptz recorded_at
    }
    quest_day_settings {
        uuid profile_id PK_FK
        date local_date PK
        boolean is_ignored
        text reason
    }
```

> Les liens `ON DELETE SET NULL` sur `foods` et `recipes` garantissent l'**immutabilité de l'historique** : supprimer un aliment ou une recette du catalogue ne supprime ni ne modifie jamais les lignes déjà enregistrées dans `meal_items` ou `recipe_items`.

### Détail des 8 tables

#### 1. `public.profiles` *(2 profils indépendants)*
| Colonne | Type | Contraintes / Défaut | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK`, `DEFAULT gen_random_uuid()` | Identifiant du profil |
| `name` | `TEXT` | `NOT NULL` | Nom affiché (`Profil 1`, `Profil 2`, modifiable) |
| `sex` | `TEXT` | `CHECK (sex IN ('male', 'female'))` | Sexe (Mifflin-St Jeor) |
| `height_cm` | `NUMERIC` | nullable | Taille en cm |
| `birth_date` | `DATE` | nullable | Date de naissance (âge recalculé à chaque date `D`) |
| `current_weight_kg` | `NUMERIC` | nullable | Dernier poids saisi manuellement |
| `activity_factor` | `NUMERIC` | `NOT NULL DEFAULT 1.2` | Multiplicateur d'activité sédentaire |
| `start_weight_kg` | `NUMERIC` | nullable | Poids de départ à J0 |
| `target_weight_kg` | `NUMERIC` | nullable | Poids objectif |
| `start_date` | `DATE` | `NOT NULL DEFAULT CURRENT_DATE` | Date de départ J0 de la Quête |
| `macro_targets` | `JSONB` | `NOT NULL DEFAULT '{}'::jsonb` | Seuils personnalisés des 8 macronutriments par profil (`{ isAuto, min, max }`) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Date de création |

#### 2. `public.foods` *(PARTAGÉE entre les 2 profils — sans `profile_id`)*
| Colonne | Type | Contraintes / Défaut | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK`, `DEFAULT gen_random_uuid()` | Identifiant de l'aliment |
| `name` | `TEXT` | `NOT NULL` | Nom de l'aliment |
| `food_type` | `TEXT` | `NOT NULL DEFAULT 'solid'`, `CHECK ('solid', 'drink')` | Solide ou boisson |
| `categories` | `TEXT[]` | `NOT NULL DEFAULT '{}'` | Catégories (`Protéiné`, `Plaisir Solide`, `Plaisir Boisson`, `Repas`) |
| `ref_basis` | `TEXT` | `NOT NULL DEFAULT 'per_100'`, `CHECK ('per_100', 'per_unit')` | Base des valeurs (`100g/100ml` ou `1 unité`) |
| `sugar_source` | `TEXT` | `NOT NULL DEFAULT 'added'`, `CHECK ('natural', 'mixed', 'added')` | Origine des sucres (`0 %`, `50 %`, `100 %` ajoutés) |
| `default_quantity` | `NUMERIC` | nullable, `CHECK (default_quantity IS NULL OR default_quantity > 0)` | Quantité/portion par défaut optionnelle |
| `default_label` | `TEXT` | nullable | Mini-label de portion optionnel (ex. `1 canette`, max 40 car.) |
| `protein` | `NUMERIC` | `NOT NULL DEFAULT 0` | Protéines (g) |
| `calories` | `NUMERIC` | `NOT NULL DEFAULT 0` | Calories (kcal) |
| `carbs` | `NUMERIC` | `NOT NULL DEFAULT 0` | Glucides (g) |
| `sugars` | `NUMERIC` | `NOT NULL DEFAULT 0` | dont Sucres (g) |
| `fat` | `NUMERIC` | `NOT NULL DEFAULT 0` | Lipides (g) |
| `saturated_fat` | `NUMERIC` | `NOT NULL DEFAULT 0` | dont Saturés (g) |
| `fiber` | `NUMERIC` | `NOT NULL DEFAULT 0` | Fibres (g) |
| `salt` | `NUMERIC` | `NOT NULL DEFAULT 0` | Sel (g) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Date de création |

#### 3. `public.recipes` *(PARTAGÉE entre les 2 profils — sans `profile_id`)*
| Colonne | Type | Contraintes / Défaut | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK`, `DEFAULT gen_random_uuid()` | Identifiant de la recette |
| `name` | `TEXT` | `NOT NULL` | Nom de la recette |
| `categories` | `TEXT[]` | `NOT NULL DEFAULT '{}'` | Catégories |
| `servings` | `NUMERIC` | `NOT NULL DEFAULT 1`, `CHECK (servings > 0)` | Nombre de portions (décimal accepté) |
| `total_weight_g` | `NUMERIC` | nullable | Poids/volume final cuit (g ou ml), optionnel |
| `is_liquid` | `BOOLEAN` | `NOT NULL DEFAULT false` | `true` si recette liquide (`ml`) |
| `note` | `TEXT` | nullable | Note / préparation optionnelle |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Date de création |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Dernière modification |

#### 4. `public.recipe_items` *(ingrédients figés d'une recette)*
| Colonne | Type | Contraintes / Défaut | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK`, `DEFAULT gen_random_uuid()` | Identifiant de la ligne |
| `recipe_id` | `UUID` | `NOT NULL`, `FK → recipes(id) ON DELETE CASCADE` | Recette parente |
| `food_id` | `UUID` | nullable, `FK → foods(id) ON DELETE SET NULL` | Aliment catalogue lié (optionnel) |
| `source_type` | `TEXT` | `NOT NULL DEFAULT 'manual'`, `CHECK ('catalog', 'history', 'manual')` | Origine de l'ingrédient |
| `name` | `TEXT` | `NOT NULL` | Nom figé |
| `food_type` | `TEXT` | `NOT NULL DEFAULT 'solid'`, `CHECK ('solid', 'drink')` | Solide ou boisson |
| `quantity` | `NUMERIC` | `NOT NULL` | Quantité utilisée |
| `unit` | `TEXT` | `NOT NULL` | Unité (`g`, `ml`, `unité`, `portion`) |
| `is_exact` | `BOOLEAN` | `NOT NULL DEFAULT true` | `true` = `✓ Sûr`, `false` = `Estimation` |
| `protein`, `calories`, `carbs`, `sugars`, `fat`, `saturated_fat`, `fiber`, `salt` | `NUMERIC` | `NOT NULL DEFAULT 0` | Les 8 macronutriments figés pour cette quantité |

#### 5. `public.meals` *(séparée par `profile_id`)*
| Colonne | Type | Contraintes / Défaut | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK`, `DEFAULT gen_random_uuid()` | Identifiant du repas |
| `profile_id` | `UUID` | `NOT NULL`, `FK → profiles(id) ON DELETE CASCADE` | Profil propriétaire |
| `title` | `TEXT` | nullable | Titre du repas (auto-généré si vide) |
| `consumed_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Horodatage complet |
| `local_date` | `DATE` | `NOT NULL` | Date locale `YYYY-MM-DD` (anti-décalage UTC) |
| `is_exact` | `BOOLEAN` | `NOT NULL DEFAULT true` | `true` = repas exact, `false` = estimation |
| `note` | `TEXT` | nullable | Commentaire optionnel |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Date d'enregistrement |

#### 6. `public.meal_items` *(lignes figées d'un repas)*
| Colonne | Type | Contraintes / Défaut | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK`, `DEFAULT gen_random_uuid()` | Identifiant de la ligne |
| `meal_id` | `UUID` | `NOT NULL`, `FK → meals(id) ON DELETE CASCADE` | Repas parent |
| `food_id` | `UUID` | nullable, `FK → foods(id) ON DELETE SET NULL` | Aliment catalogue lié (optionnel) |
| `recipe_id` | `UUID` | nullable, `FK → recipes(id) ON DELETE SET NULL` | Recette liée (optionnel) |
| `name` | `TEXT` | `NOT NULL` | Nom figé |
| `food_type` | `TEXT` | `NOT NULL DEFAULT 'solid'`, `CHECK ('solid', 'drink')` | Solide ou boisson |
| `quantity` | `NUMERIC` | `NOT NULL` | Quantité consommée |
| `unit` | `TEXT` | `NOT NULL`, `CHECK ('g', 'ml', 'unité', 'portion')` | Unité consommée |
| `is_exact` | `BOOLEAN` | `NOT NULL DEFAULT true` | `true` = `✓ Sûr`, `false` = `Estimation` |
| `protein`, `calories`, `carbs`, `sugars`, `fat`, `saturated_fat`, `fiber`, `salt` | `NUMERIC` | `NOT NULL DEFAULT 0` | Les 8 macronutriments figés pour cette quantité |

#### 7. `public.weight_logs` *(séparée par `profile_id`)*
| Colonne | Type | Contraintes / Défaut | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK`, `DEFAULT gen_random_uuid()` | Identifiant de la pesée |
| `profile_id` | `UUID` | `NOT NULL`, `FK → profiles(id) ON DELETE CASCADE` | Profil propriétaire |
| `weight_kg` | `NUMERIC` | `NOT NULL` | Poids relevé manuellement (kg) |
| `local_date` | `DATE` | `NOT NULL` | Date locale `YYYY-MM-DD` (sert au `Socle(D)` historique) |
| `recorded_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Horodatage précis (départage plusieurs pesées le même jour) |

#### 8. `public.quest_day_settings` *(clé primaire composite)*
| Colonne | Type | Contraintes / Défaut | Description |
| :--- | :--- | :--- | :--- |
| `profile_id` | `UUID` | `PK`, `FK → profiles(id) ON DELETE CASCADE` | Profil propriétaire |
| `local_date` | `DATE` | `PK` | Date locale concernée |
| `is_ignored` | `BOOLEAN` | `NOT NULL DEFAULT true` | `true` = journée exclue du cumul et de la moyenne |
| `reason` | `TEXT` | nullable | Note / raison optionnelle (ex. oubli de saisie) |

### Index
- `idx_meals_profile_local_date` sur `public.meals(profile_id, local_date DESC)`
- `idx_meal_items_meal_id` sur `public.meal_items(meal_id)`
- `idx_recipe_items_recipe_id` sur `public.recipe_items(recipe_id)`
- `idx_weight_logs_profile_local_date` sur `public.weight_logs(profile_id, local_date DESC)`

### Fonctions RPC SQL

1. **`public.get_daily_calories(p_profile_id UUID, p_start_date DATE, p_end_date DATE)`**
   - Retourne : `TABLE(local_date DATE, total_calories NUMERIC, meal_count INT, has_estimation BOOLEAN)`
   - Logique : `INNER JOIN meal_items` + `GROUP BY m.local_date HAVING COUNT(mi.id) > 0` (un repas vide ne compte jamais). `has_estimation` vaut `BOOL_OR((NOT m.is_exact) OR (NOT mi.is_exact))`.

2. **`public.search_past_meal_items(p_profile_id UUID, p_query TEXT DEFAULT '', p_limit INT DEFAULT 50)`**
   - Retourne : `TABLE(id UUID, meal_id UUID, meal_title TEXT, local_date DATE, consumed_at TIMESTAMPTZ, food_id UUID, recipe_id UUID, name TEXT, food_type TEXT, quantity NUMERIC, unit TEXT, is_exact BOOLEAN, sugar_source TEXT, protein NUMERIC, calories NUMERIC, carbs NUMERIC, sugars NUMERIC, fat NUMERIC, saturated_fat NUMERIC, fiber NUMERIC, salt NUMERIC)`
   - Logique : strictement filtrée sur `m.profile_id = p_profile_id`, dédupliquée par `(LOWER(TRIM(mi.name)), mi.unit, ROUND(mi.calories::numeric, 1), ROUND(mi.protein::numeric, 1))` via `SELECT DISTINCT ON` en conservant la date la plus récente (`m.consumed_at DESC, mi.id DESC`), puis limitée à `1..100` (`50` par défaut).

3. **`public.get_daily_macros(p_profile_id UUID, p_start_date DATE, p_end_date DATE)`** *(Module 3 Tendances)*
   - Retourne : `TABLE(local_date DATE, meal_count INT, has_estimation BOOLEAN, calories NUMERIC, protein NUMERIC, carbs NUMERIC, sugars NUMERIC, added_sugars NUMERIC, fat NUMERIC, saturated_fat NUMERIC, fiber NUMERIC, salt NUMERIC)`
   - Logique : `INNER JOIN meal_items` + `GROUP BY m.local_date HAVING COUNT(mi.id) > 0` (exclut strictement les repas vides), calcule `added_sugars` via `mi.sugars * CASE mi.sugar_source WHEN 'natural' THEN 0 WHEN 'mixed' THEN 0.5 ELSE 1 END`, trié `local_date ASC`.

### RLS, Privilèges `GRANT`, Migrations & Seed
- **RLS** : activée sur les 8 tables avec policies V1 permissives (`FOR ALL USING (true) WITH CHECK (true)`).
- **`GRANT` explicites** aux rôles `anon, authenticated` :
  - `GRANT USAGE ON SCHEMA public`
  - `GRANT SELECT, INSERT, UPDATE, DELETE` sur les 8 tables
  - `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public`
  - `GRANT EXECUTE` sur `get_daily_calories(UUID, DATE, DATE)`, `search_past_meal_items(UUID, TEXT, INT)` et `get_daily_macros(UUID, DATE, DATE)`
- **Seed minimal** : insère uniquement `Profil 1` et `Profil 2` (`activity_factor = 1.2`, `start_date = CURRENT_DATE`) si la table `profiles` est vide. **Aucun aliment ni aucune recette pré-remplis.**
- **Migrations non destructives** :
  - `supabase/migrations/20261220_update_rpcs.sql` met à jour les 2 RPC et applique les `GRANT` sur une base Supabase déjà créée sans perte de données.
  - `supabase/migrations/20261222_add_macro_targets.sql` ajoute la colonne `macro_targets JSONB NOT NULL DEFAULT '{}'::jsonb` sur `public.profiles`.
  - `supabase/migrations/20261222_add_sugar_source_macro_targets_and_trends.sql` ajoute `profiles.macro_targets`, `sugar_source` sur `foods` / `recipe_items` / `meal_items`, met à jour `search_past_meal_items` et crée/met à jour `get_daily_macros` (avec `added_sugars`).
  - `supabase/migrations/20261223_add_food_default_quantity.sql` ajoute `default_quantity` (`> 0` si non `NULL`) et `default_label` sur `public.foods`.

### Fallback `localStorage` (`src/lib/dataStore.ts`)
- Si `NEXT_PUBLIC_SUPABASE_URL` ou `NEXT_PUBLIC_SUPABASE_ANON_KEY` est absent, toute l'API passe automatiquement en mode `localStorage` (`suivi_local_db_v1`) avec parité complète (mêmes 8 collections, `getMealsByDate`, `getDailyMacros`, `updateProfileMacroTargets`, déduplication, `has_estimation`, exclusion des repas vides, mise à jour en cascade sécurisée et export/import JSON préservant `macro_targets`).
- Les accès `window.localStorage` sont protégés par `hasBrowserStorage()` (`typeof window.localStorage?.getItem === 'function'`) pour une compatibilité SSR propre avec Node.js v25+.

---

## 7. Sous-application 2 : DVDthèque Famille (`/dvd`, accent `#f59e0b`)

Sous-application PWA autonome et totalement isolée (aucun lien vers `/` ni `/nutrition`), protégée par `NEXT_PUBLIC_FAMILY_PIN` si défini. Intègre l'**API TMDB en français (`fr-FR`)** côté serveur (cache `revalidate: 86400`, clé `TMDB_API_KEY` v3 ou Read Access Token v4, dégradation propre si absente) pour la recherche manuelle et l'enrichissement automatique lors de l'import JSON Gemini ; la colonne `tmdb_id` existante est réutilisée sans modification du schéma Supabase. Les affiches utilisent `poster_url` en `<img>` (`loading="lazy"` + fallback `onError`).

### Multi-comptes famille (4 membres)
- Section **« Compte actif »** en haut de l'onglet **`Réglages`** (`DvdSettingsTab.tsx`) permettant de basculer sans mot de passe entre **4 profils génériques éditables** (`Membre 1` à `Membre 4`), choix mémorisé en `localStorage` (`dvd_active_member_id`).
- **Redirection automatique** vers **`Collection`** après chaque changement de membre afin d'afficher immédiatement ses filtres et son bandeau de rappel de notation.
- **Rappel discret cliquable** du membre actif dans l'en-tête mobile et la barre latérale desktop (pastille couleur + prénom ouvrant directement **`Réglages`**).

### Responsive Mobile PWA & Desktop
- **Mobile (`< md`)** : en-tête compact avec tiroir **`< Menu`**, barre basse flottante glassmorphism (`DvdBottomNav.tsx`, safe-area iOS `pb-[calc(env(safe-area-inset-bottom)+1rem)]`), grilles d'affiches `grid-cols-2`, bouton flottant `+`, modales adaptées plein écran.
- **Tablette & Ordinateur (`>= md / lg`)** : barre basse flottante masquée (`md:hidden`) au profit d'une **barre latérale gauche compacte** (`DvdSidebar.tsx` : bouton `+ Ajouter`, 4 onglets avec badges sorties / pool famille, sélecteur des 4 membres, statut stockage). Grilles d'affiches `sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6`. Page de détail dédiée **`/dvd/[id]`** (`DvdDetailPageClient.tsx`) en **2 colonnes** dès `md` (`280px` affiche + bouton tirage `sticky` à gauche ; métadonnées, localisation et visionnages/épisodes fluides à droite).
- **PWA standalone** : manifest `/dvd/manifest.webmanifest` avec `display: 'standalone'`, `orientation: 'any'`, `theme_color: '#09090b'` (compatible téléphone, tablette et ordinateur) et icônes panda dédiées **`public/dvd-icon.svg`** (`purpose: 'any'`, favicon & `apple-touch-icon`) et **`public/dvd-icon-maskable.svg`** (`purpose: 'maskable'`, fond plein cadre & illustration centrée à 82 %).

- **Menu hamburger (`DvdMenuDrawer.tsx`)** : accessible en haut à gauche sur mobile **et** desktop (`DvdSidebar.tsx`), permet de basculer entre **`DVDthèque`** (changement de membre **totalement libre, sans aucun code PIN**) et **`Wishlist`** (protégée par un **PIN 4 chiffres propre à chaque membre**), et intègre le sélecteur de thème **`Apparence`** (`ThemeToggle`).
- **Navigation (barre basse mobile / sidebar desktop à 5 onglets)** :
`Collection` · `Étagères` · `Hasard` *(libellé desktop `Au hasard`)* · `Listes` · `Réglages`

1. **`Collection`** (`src/components/dvd/DvdCollectionTab.tsx`) :
   - Recherche instantanée (`title_fr`, `title_original`, `director`, `cast_members`, `genres`, `note`, `source_note`, `barcode`).
   - Bouton prioritaire **« Manquants / Prêtés »** avec compteur badge (filtre les œuvres/saisons `physical` avec `presence_status IN ('loaned', 'missing')`).
   - Filtres rapides : `Tous` / `Films` / `Séries`, `Physique` / `Streaming`, `Non vu par [membre]`, **`Coups de cœur (≥ 4★)`**, et panneau `Filtres` (`Genre`, `Langue`, `Format`, `Pièce`, `Étagère`, **`Propriétaire`** : `Tous` / chaque membre / `Famille / Commun` ; un film matche si `owner_member_ids` contient le membre, une série si son `owner_member_ids` principal **ou** celui d'une saison le contient, `Famille / Commun` si `[]`).
   - **Tri enrichi & mémorisé (7 modes)** : **`Titre A → Z`** (`localeCompare('fr')`, défaut), **`Mieux notés ↓`** et **`Moins bien notés ↑`** (moyenne famille, œuvres non notées toujours en bas), **`Année ↓`** et **`Année ↑`** (œuvres sans année toujours en bas), **`Date d'ajout ↓`** et **`Date d'ajout ↑`** (basé sur `created_at`). Égalité départagée par `title_fr`. Choix persisté en `localStorage` (`dvd_collection_sort_mode`, compatible SSR) et conservé lors de la réinitialisation des filtres.
   - **Affichage progressif 100 % client (0 requête Supabase supplémentaire)** : chargement par tranches de **100 œuvres** via `IntersectionObserver` (`rootMargin: '400px'`, réinitialisé à `100` dès qu'un filtre, recherche, mode de possession, tri ou membre change). En mode `Physique + Streaming`, le budget visible est partagé (physiques d'abord, puis streaming). Affiche un compteur discret **`X / Y affichés`** et un bouton de secours **`Afficher plus (X restants)`** lorsque `total > 100`. Optimisation DOM via `content-visibility: auto` (`contain-intrinsic-size` adapté sur `Grille` & `Détaillé`) et `loading="lazy"` sur les affiches `<img>`.
   - **Distinction visuelle `Physique` vs `Streaming` (uniforme dans `/dvd`)** : les titres `physical` restent totalement neutres (`border-[#27272a]`). Les titres `streaming_only` sont entourés d'une **bordure cyan dédiée (`#06b6d4` / `border-cyan-500/60`)** avec un badge cyan **`Streaming`** (et la `source_note` si renseignée) accompagné de l'icône `Tv` dans `Collection` (`Grille` & `Détaillé`), `Listes` (`Temporaires` & `Permanentes`, `Simple` & `Détaillé`) et la carte résultat de `Au hasard`.
   - **Filtre de possession à 3 modes (`Physique` par défaut)** : **`Physique`** (actif par défaut, titres `physical` uniquement), **`Physique + Streaming`** (affiche **2 sections séparées** : `Collection physique (X)` en haut, séparateur horizontal, puis `Hors collection / Streaming (Y)` en bas avec contour cyan), et **`Streaming`** (titres `streaming_only` uniquement).
   - **Bandeau discret de recherche** : en mode `Physique`, si une recherche correspond aussi à des titres `streaming_only` masqués, un bandeau cyan *« X résultat(s) masqué(s) dans Streaming — Afficher »* permet de basculer en 1 tap vers `Physique + Streaming` (ou `Streaming` si 0 résultat physique).
   - Bandeau de filtre actif + bouton **`Réinitialiser`** (notamment après clic sur un acteur, réalisateur ou genre depuis une fiche).
   - Toggle compact **`Grille | Détaillé`** (`LayoutGrid` / `List`) à gauche du tri, mémorisé en `localStorage` (`dvd_collection_view_mode`, défaut `'grid'`).
   - Mode **`Grille`** : affiches responsive (`grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6`) avec badges type (`Série`), format, badge discret **`Coffret`** (`Layers`, si `item.boxset_id` est renseigné), badge discret **`×2` / `×N`** (si plusieurs exemplaires partagent le même `tmdb_id`), statut (`Prêté` / `Manquant` / badge cyan `Streaming` + `source_note`), note moyenne famille (`★ 4,3`), petits points couleur côte à côte des **`Propriétaire(s)`** (infobulle `title`), bouton rapide **pool de tirage** (`Dices`) et mini indicateur vu / progression (`X/Y`, consolidé sur tous les exemplaires partageant le même `tmdb_id`).
   - Mode **`Détaillé`** : cartes horizontales mobile & desktop avec miniature, titre FR, année, format, badge discret **`Coffret`** (`Layers`, si `item.boxset_id` est renseigné), badge discret **`×2` / `×N`** (si doublons `tmdb_id`), pastilles couleur + prénoms des **`Propriétaire(s)`** (ou `Famille` si `[]`), badge cyan `Streaming` (+ `source_note`) ou `Prêté`/`Manquant`, résumé (`synopsis` `line-clamp-2` mobile / `md:line-clamp-3` desktop), durée (ou saisons/ép.), genres, **réalisateur / créateur et 3–4 premiers acteurs cliquables** (ordre exact de `cast_members`, filtrage direct sans ouvrir la fiche), sans emplacement ni note moyenne, avec bouton rapide de tirage.
   - État vide affichant un rappel discret lorsqu'un filtre lié au membre actif (ex. *« Non vu par [prénom] »*) est activé, avec bouton rapide de réinitialisation.
   - Bouton flottant `+` (mobile uniquement, `+ Ajouter` dans la sidebar desktop) ouvrant `DvdAddModal`.
   - Clic sur une œuvre (modes `Grille` et `Détaillé`, `Étagères`, `Au hasard` « Ouvrir la fiche » et titre du bandeau `DvdReviewPromptBanner`) navigue vers la page dédiée **`/dvd/[id]`** (les boutons rapides `Dices`, réalisateur et acteurs gardent `e.stopPropagation()`).
   - Lecture des paramètres URL **`/dvd?search=...`** et **`/dvd?genre=...`** (`useSearchParams()` enveloppé dans `<Suspense>` dans `src/app/dvd/page.tsx`) pour pré-appliquer automatiquement le filtre dans `Collection` (et nettoyer l'URL au clic sur `Réinitialiser`).
2. **Page de détail dédiée `/dvd/[id]` (`src/app/dvd/[id]/page.tsx` & `DvdDetailPageClient.tsx`)** :
   - Route dynamique Next.js 15 (`await params`) réaffirmant `metadata.manifest = '/dvd/manifest.webmanifest'`, sans `DvdBottomNav` ni `DvdSidebar`.
   - **Header `sticky top-0`** (`backdrop-blur-md`) : bouton retour `←` (`router.back()` si historique interne présent, sinon `router.push('/dvd')`), titre FR tronqué au centre, boutons **`Modifier`** (ouvre `DvdEditModal`) et **`Supprimer`** (avec `ConfirmDialog`, puis `router.replace('/dvd')`). Icônes compactes sur mobile, icônes + libellés sur desktop.
   - États dédiés : **chargement**, **erreur Supabase** (avec `Réessayer` et retour `/dvd`), et **titre introuvable** avec bouton de retour vers `/dvd`.
   - **Responsive** : **1 colonne** sur mobile (affiche centrée `w-48 sm:w-56`, safe-area `pb-[calc(env(safe-area-inset-bottom)+1rem)]`), **2 colonnes dès `md`** (`md:grid-cols-[280px_1fr]`, colonne gauche affiche + bouton tirage en `md:sticky md:top-20 md:self-start`, contenu fluide à droite `min-w-0`).
   - Bouton **`+ Ajouter au tirage` / `Dans le tirage`** (`dvd_random_pool`) et pastilles des membres proposant le titre.
   - Bouton discret **`Listes`** (`ListPlus`) ouvrant un sélecteur compact avec **deux blocs strictement séparés** : **Listes temporaires** (`dvd_temp_lists`) et **Listes permanentes** (`dvd_perm_lists`), ajout/retrait instantané en 1 tap dans la table correspondante uniquement.
   - **Acteurs, réalisateur/créateur et genres cliquables** redirigeant vers **`/dvd?search=...`** ou **`/dvd?genre=...`**.
   - **Carte `LOCALISATION` (harmonisée avec `SYNOPSIS` / `CASTING`, édition inline par brouillon)** : en lecture, en-tête discret `LOCALISATION` + bouton ambre **`Modifier`** (`Pencil`) ; en **`Physique`**, pastille `MapPin` ambre alignée verticalement à côté d'un bloc sur **2 lignes distinctes** (**Ligne 1** : nom de la **Pièce** en `text-base font-semibold` ; **Ligne 2** : icône `Layers` + nom de l'**Étagère** en style secondaire + pill ambre `Étage N`, ou *« Emplacement non défini »*), **sans** mot `Présence`, **sans** badge de statut (`presence_status` conservé intact en base) et **sans** mention de surcharges de saisons ; en **`Streaming`**, carte teintée cyan (`bg-cyan-500/5 border-cyan-500/30`), pastille `Tv` + `Streaming` + badge cyan `source_note` si renseignée. Au clic sur **`Modifier`**, ouvre un brouillon local sans sauvegarde auto : switch **`Physique | Streaming`**, **`DvdVisualLocationPicker`** en `Physique` (pills `Pièce` → `Étagère` → mini-pile `Étage`), champ `Plateforme / Source` (`16px`) + pills rapides (`Netflix`, `Disney+`, `Prime Video`, `Apple TV+`, `Canal+`, `Arte`) en `Streaming`, boutons **`Annuler`** et **`Enregistrer`** (désactivé si non modifié ; `ConfirmDialog` lors d'un passage `Physique → Streaming` si un emplacement physique existe ; `preserve_presence: true` lors d'une modification en `Physique`).
   - **Badges, propriétaires & note moyenne famille** : badges type (`Film`/`Série`) et `Streaming` (si `streaming_only`), **sans** badge `Sûr` / `Estimation` (masqué dans tout `/dvd` ; `is_exact` est conservé en base et forcé à `true`). **Pastilles couleur + prénoms de tous les propriétaires** (ou `Famille / Commun` si `[]`) affichées dans les métadonnées. **Note moyenne famille** (`★ 4,3`) affichée en haut de la fiche (mobile et desktop) si au moins une note existe.
   - **Visionnage & historique complet (`DvdInlineWatchLogger.tsx`, `DvdEditWatchModal.tsx`, `DvdStarRating.tsx`)** : enregistrer un nouveau visionnage crée **toujours** une nouvelle ligne dans `dvd_watches` (aucun écrasement). La modale `DvdLogWatchModal.tsx` reste utilisée depuis `Au hasard` (`/dvd`). Le statut **« Vu »**, la note moyenne famille, la progression des saisons et la liste des visionnages consolidés reflètent automatiquement tous les exemplaires partageant le même `tmdb_id` (`getWatchesForItemOrTmdb`, sans doublon d'ID de ligne `dvd_watches`).
   - **Carte `Autre(s) exemplaire(s) dans la collection`** : affichée sous `Localisation` lorsqu'au moins une autre fiche partage le même `tmdb_id`, listant chaque autre exemplaire trié par qualité (`4K > Blu-ray > DVD > Streaming`) avec format ou badge cyan `Streaming` (+ `source_note`), pastilles couleur/prénoms des propriétaires (ou `Famille / Commun`), emplacement physique si applicable, et lien direct vers `/dvd/[other.id]`.
   - **Carte `COFFRET` (films uniquement)** : si `item.boxset_id` est renseigné et que d'autres films appartiennent au même coffret, affiche une carte compacte (en-tête = nom du coffret si défini, sinon `Coffret · X films`) présentant une grille cliquable des affiches des autres films (affiche + titre + année uniquement, sans localisation ni synopsis) redirigeant vers `/dvd/[other.id]`. Toute modification des champs communs d'un film lié à un coffret (emplacement inline dans `LOCALISATION` ou format/code-barres/emplacement/propriétaires dans `DvdEditModal`) demande une confirmation (`ConfirmDialog`) avant de synchroniser tout le coffret (`syncDvdBoxset`), et un passage en `Streaming` détache le film du coffret (avec dissolution automatique s'il ne reste qu'1 film).
     - **Barre d'action principale (Films)** : bouton accentué `#f59e0b` **`Vu` / `Vu ✓`** + petit bouton icône-only **neutre** (`CalendarPlus`, **sans** `#f59e0b`) *« Ajouter un ancien visionnage »*. Si le membre actif n'a pas encore de visionnage daté d'aujourd'hui, `Vu` déplie/replie l'enregistreur inline (date fixée à aujourd'hui). Si le membre actif a déjà un visionnage d'aujourd'hui, **`Vu ✓`** supprime toute la séance du jour (`deleteDvdWatches`, tous membres confondus), avec `ConfirmDialog` dès qu'une note/commentaire est présent ou que plusieurs membres sont concernés.
     - **Enregistreur inline extensible (`DvdInlineWatchLogger.tsx`)** : pleine largeur sans modale (mobile & desktop), sélection multi-membres (« Vu avec »), date masquée si ouvert via `Vu` ou sélecteur `<input type="date">` `16px` + toggle **« Date inconnue »** si ouvert via le bouton neutre d'ancien visionnage. Note (1–5★) et commentaire (`16px`) appliqués **uniquement** au membre actif (`logged_by_member_id = activeMemberId` ; les autres membres cochés restent à `rating = null`, `comment = null`, `review_prompt_dismissed = false` pour déclencher `DvdReviewPromptBanner`). Case cochée par défaut *« Retirer du tirage au sort »* si l'œuvre est dans `dvd_random_pool`.
   - **Séries** : progression par saison (`X / Y ép.`), **badge cyan `Streaming` ou emplacement physique** (hérité ou surchargé) affiché sur chaque saison selon sa possession effective (`season.ownership_type ?? item.ownership_type`), **bascule individuelle `Physique | Streaming`** (`updateDvdSeasonOwnership`, sans toucher aux autres saisons ni à la série parente), badges discrets si les **propriétaires de la saison** diffèrent de ceux de la série et pills multi-choix inline **`Propriétaire(s) S#`** (`updateDvdSeasonOwners`, héritage par défaut de la série si `[]`), `Tout marquer vu`, **`Noter la saison`** (`season_id`, `episode_number = null`) et bouton icône neutre d'ancien visionnage utilisant le **même enregistreur inline `DvdInlineWatchLogger.tsx`**, grille d'épisodes avec tap rapide `Vu aujourd'hui` / `Retirer vu` + note/commentaire inline ou modale par épisode, et surcharge optionnelle de lieu/prêt propre à chaque saison physique (y compris si la série parente est en `streaming_only`).
   - **Historique (films, saisons, épisodes)** : tri chronologique décroissant avec les **dates inconnues tout en bas**, pastille/nom membre, date ou *« Date inconnue »*, badge **`Re-visionnage`** à partir de la 2ᵉ entrée chronologique d'un même membre, étoiles `#f59e0b`, commentaire. Sur chaque ligne : **`Modifier`** (`Pencil`, ouvre `DvdEditWatchModal.tsx` plein écran mobile / centrée desktop avec anti-perte `useUnsavedChanges` — fermeture/annulation sans quitter `/dvd/[id]`) et **`Supprimer`** (`Trash2`, **toujours** confirmé par `ConfirmDialog`).
   - **Bandeau de rappel de notation (`DvdReviewPromptBanner.tsx`)** : affiché discrètement en haut de `/dvd` quand un autre membre t'a coché sans note ni commentaire (`logged_by_member_id !== activeMemberId` et `review_prompt_dismissed === false`), avec lien direct vers `/dvd/[id]` et actions **`Noter / Commenter`** (formulaire inline) et **`Ignorer`**.
   - **Modale de modification locale (`DvdEditModal.tsx`)** : ouverte au clic sur **`Modifier`** depuis `/dvd/[id]`, réutilise `DvdItemFormFields.tsx` (mode `'edit'`, accordéon `Détails & Casting` fermé par défaut, plein écran sur mobile, centrée `max-h-[90vh]` avec header/footer `sticky` sur desktop, champ `poster_url` en `type="text" inputMode="url"` pour éviter tout blocage HTML5 silencieux sur une URL relative). Préserve la valeur existante de `presence_status` (`loaned`/`missing`/`on_shelf`) sans l'exposer ni écraser l'emplacement via `dvd_last_location`, et réinitialise proprement `initialFormValue` / `formValue` à la fermeture. `useUnsavedChanges` possède des surcharges TypeScript strictes (comparaison `DvdItemInput` par défaut via `isDvdItemFormDirty`, générique `<T>` uniquement avec `isDirtyCheck` explicite) et s'appuie sur `forceDirty` pour les modifications de coffret non encore enregistrées (renommage d'un coffret existant ou brouillon d'un nouveau coffret avec nom/films ajoutés) : **`Enregistrer`** se déverrouille immédiatement dès qu'un champ du film ou du coffret change, et l'interception de fermeture (`×`, `Annuler`, `Échap`, backdrop via `ConfirmDialog`) ne se déclenche que lorsqu'il y a de vraies modifications. En cas de colonne `boxset_id` absente sur Supabase (avant exécution de `20261231_add_dvd_boxsets.sql`), `updateDvdItem` et `deleteDvdItem` ignorent proprement `boxset_id` (`isMissingColumnError`) sans bloquer la sauvegarde des métadonnées. Annuler, fermer ou abandonner ferme uniquement la modale et **laisse l'utilisateur sur `/dvd/[id]`** sans redirection ; enregistrer sauvegarde puis recharge les données de la fiche sur `/dvd/[id]`.
3. **Ajout manuel, recherche TMDB & Import JSON Gemini (`DvdAddModal.tsx`, `DvdItemFormFields.tsx`, `src/lib/tmdb/*`)** :
   - **Routes API serveur TMDB** (`revalidate: 86400`, clé `TMDB_API_KEY` strictement côté serveur via `src/lib/tmdb/server.ts`, support automatique Bearer v4 JWT ou `?api_key=` v3) :
     - `GET /api/tmdb/search?q=...&type=movie|tv&year=...` : retourne jusqu'à 8 candidats normalisés (`w500`).
     - `GET /api/tmdb/details?id=...&type=movie|tv` : `append_to_response=credits,images` & `include_image_language=fr,en,null` ; priorité **affiche `fr` → `en` → défaut**, fallback **synopsis `en-US`** si vide en français, et fallback **affiches de saisons** EN si absentes en FR.
     - `GET /api/tmdb/images?id=...&type=movie|tv` : appelle `/{type}/{id}/images` sans filtre de langue afin de lister toutes les affiches disponibles (`thumb_url` `w185`, `preview_url` `w500`), triées par `vote_average DESC, vote_count DESC`, avec la liste des langues disponibles triée (`Français`, `Anglais`, `Sans texte`, puis ordre alphabétique français) et repli propre si `TMDB_API_KEY` est absent ou en erreur.
     - Logique pure & types dans `src/lib/tmdb/mapper.ts` (`formatLanguageLabelFr`, `pickPreferredPosterPath`, `mapTmdbSearchResult`, `mapTmdbDetails`, `mapTmdbImagesResponse`, `selectInitialPosterLanguage`, `extractTmdbFilePath`, `isSamePosterUrl`, `evaluateTmdbConfidence`).
   - **Formulaire réutilisable `DvdItemFormFields.tsx`** (champs en `16px`, aucune section « Déjà vu » ni sélecteur `Sûr` / `Estimation`, `presence_status` retiré du formulaire et forcé à `'on_shelf'` à la création / préservé en modification) partagé entre l'onglet `Manuel` de `DvdAddModal`, `DvdEditModal` (sur `/dvd/[id]`) et la sous-modale d'édition d'un élément du lot. La barre d'onglets **`Manuel` | `JSON Gemini` | `Coffret`** en haut de `DvdAddModal` permet aussi de créer des coffrets de films. Toute création et modification forcent automatiquement **`is_exact: true`**. Organisation verticale en cartes propres :
     - **En-tête `Film` | `Série`** : sélecteur segmenté principal en création (barre discrète en édition), adaptant les libellés (`Réalisateur` / `Créateur`, `Durée (min)` / **`Durée / ép. (min)`**) et filtrant la barre de recherche rapide **TMDB** (`16px`, debounce 300 ms, `TMDB #id`, sans écraser les champs physiques).
     - **Carte 1 — `Identité`** (2 colonnes `md+`) : aperçu affiche **`2:3`** (`<img>` + fallback `onError`, **cliquable pour ouvrir le sélecteur & zoom unifié `DvdPosterPickerModal.tsx`**) et `URL de l'affiche` compact à gauche ; `Titre français *`, `Titre original`, `Année` | `Durée`, `Réalisateur`/`Créateur` et `Langues` à droite.
     - **Sélecteur & Zoom d'affiches TMDB unifié (`DvdPosterPickerModal.tsx`)** : accessible au clic sur l'affiche dans `DvdItemFormFields` (`DvdAddModal` Manuel / JSON unique, `DvdEditModal`, sous-modales Lot/Coffret), `DvdAddModal` (vues **Lot** et **Coffret**), `DvdWishlistFormFields` et la vue **Lot** de la Wishlist. Chargement paresseux via `GET /api/tmdb/images` uniquement à l'ouverture si `tmdb_id` est défini (sinon simple zoom + message *« Aucune autre affiche TMDB associée »*). Grand aperçu en haut (`object-contain`), galerie de vignettes `w185` (`loading="lazy"`, pagination `Afficher plus` par 36, badge `Actuelle`, ring ambre `#f59e0b`), `<select>` `16px` de toutes les langues disponibles + `Toutes les langues (N)` (défaut **`Français`**, bascule auto **`Anglais`** avec note explicative si absent, sinon `Sans texte`). Rendu en portail React avec capture `Échap`, validation uniquement via **`OK`** (format `w500` `preview_url`, sans effet si inchangé ; `Annuler` / `×` / backdrop / `Échap` restaurent l'originale) et mise à jour strictement isolée à la fiche cliquée dans les vues Lot/Coffret (`hasCustomMetadata: true`).
     - **Carte 2 — `Possession & Emplacement`** (bloc unifié **`Physique` | `Streaming`**) : en `Physique`, `Format` | `Code-barres (EAN)` puis **sélecteur visuel d'emplacement (`DvdVisualLocationPicker.tsx`)** en 3 niveaux (**pills `Pièce` → pills `Étagère` → mini-pile verticale d'`Étage`** de haut en bas avec surbrillance ambre `#f59e0b`). Présélection automatique si la pièce n'a qu'une étagère et si l'étagère n'a qu'un étage (`shelf_count === 1`), et **mémorisation du dernier emplacement physique (`dvd_last_location` en `localStorage`, via `src/lib/dvd/lastLocation.ts`)** appliquée aux nouveaux ajouts (jamais en modification). En `Streaming`, le même bloc affiche `Plateforme / Source` et les pills rapides (`Netflix`, `Disney+`, `Prime Video`, `Apple TV+`, `Canal+`, `Arte`). **Sélecteur multi-choix `Propriétaire(s)`** (pills toggles membres avec pastille couleur + bouton **`Famille / Commun`** réinitialisant `[]`, commun à `Physique` & `Streaming`) : pré-sélectionne **`[activeMemberId]`** en création / en lot, **`[item.added_by_member_id]`** lors d'un transfert depuis la Wishlist, et les propriétaires actuels en modification.
     - **Carte `Saisons`** (uniquement si `Série`) : avec pills multi-choix **`Propriétaire(s) S#`** compactes par saison (hérite par défaut des propriétaires de la série lorsque `[]` ; badges discrets si différent).
     - **Carte 3 — `Détails & Casting`** (accordéon repliable : **ouvert par défaut** en création vierge, **fermé par défaut** après TMDB / JSON ou en modification, avec mini résumé) : `Synopsis`, `Genres`, `Acteurs` (réordonnables `←` / `→`).
     - **Carte 4 — `Note personnelle`**.
     - **Gestion complète des doublons `tmdb_id`** (`findDvdItemsByTmdbId`, `getDvdDuplicateCountMap`, `rankDvdQuality`, `getWatchesForItemOrTmdb`, `buildConvertedPhysicalInput` dans `src/lib/dvd/domain.ts`) sans modification du schéma Supabase :
       - **Alerte visuelle rouge pastel (Clair / Sombre / Auto)** : bannière de doublon `tmdb_id` sous la recherche TMDB en rouge pastel avec bordure uniforme arrondie (`border border-red-300 dark:border-red-500/40 rounded-2xl`) et icône `AlertTriangle`, petit badge **`Doublon`** dans le coin supérieur droit de l'aperçu affiche de la carte `Identité`, et bouton principal de validation passant en style rouge/corail discret (**`Ajouter en doublon`** / **`Enregistrer en doublon`**).
       - **Ajout manuel ou JSON unique (`DvdAddModal.tsx`)** : si un doublon `tmdb_id` existe uniquement en `streaming_only` et que la nouvelle fiche est en `physical`, bannière rouge pastel **« Ce titre existe déjà en streaming »** (détail de chaque fiche conservé) puis `ConfirmDialog` à 3 choix (**`Convertir en physique`** — met à jour la fiche streaming existante en conservant son `id`, ses IDs de saisons et ses visionnages — / **`Ajouter en doublon`** / **`Annuler`**). Si un doublon `physical` existe déjà, bannière rouge pastel détaillée (format, propriétaires, emplacement) et `ConfirmDialog` obligatoire (**« Doublon détecté — Ajouter quand même ? »**). En cas de transfert depuis la Wishlist, l'article n'est supprimé de `dvd_wishlist` qu'après confirmation et enregistrement réussi (conversion ou ajout).
       - **Séries existantes (même `tmdb_id`, mode fusion de saisons)** : ne crée pas de doublon de la fiche série ; affiche une bannière rouge pastel proposant de **fusionner / ajouter des saisons** sur la fiche existante, liste toutes les saisons (saisons déjà présentes grisées avec badge `Déjà présente · Physique` ou `Déjà présente · Streaming` ; saisons streaming existantes cochables pour basculer en physique si le formulaire est en `physical` ; saisons manquantes **décochées par défaut**). Les saisons cochées reçoivent `owner_member_ids`, `location_id`, `shelf_level` et `ownership_type` du formulaire sans modifier les autres saisons ni la série parente (`mergeDvdSeriesSeasons`), et le bouton principal devient **`Ajouter les saisons sélectionnées (N)`** (désactivé à `0`).
       - **Modification (`DvdEditModal.tsx`)** : exclut `editingItem.id` de la détection (`findDvdItemsByTmdbId(items, tmdbId, item.id)`). Si le `tmdb_id` correspond déjà à une autre fiche, affiche la bannière rouge pastel, le badge `Doublon` sur l'affiche, passe le bouton principal à **`Enregistrer en doublon`** (style rouge/corail discret) et exige une confirmation explicite (**« Doublon détecté — Enregistrer quand même ? »**) avant de sauvegarder. Pour `media_type === 'movie'` (en mode physique), affiche une case **`Coffret`** à droite de **`Code-barres (EAN)`** ; une fois cochée, ouvre la carte **`Coffret`** fonctionnant intégralement en **brouillon local** (`initialBoxsetMovieIds` / `draftBoxsetMovieIds`, aucune écriture en base avant **« Enregistrer »**) : nom optionnel `16px`, films déjà liés en style neutre, films fraîchement ajoutés au brouillon surlignés en **vert pastel** (`bg-emerald-50 border-emerald-300 dark:bg-emerald-500/15 dark:border-emerald-500/40`), retrait immédiat du brouillon via poubelle (sans modale de dissolution avant sauvegarde), recherche instantanée `16px` des films existants insensible aux accents, trémas, ligatures (`œ`/`æ`) et à la casse (`normalizeSearchText`) (format ou `Streaming`, pastilles/prénoms propriétaires et badge `Dans un autre coffret` avec avertissement avant ajout au brouillon). `forceDirty` compare les listes triées (`.slice().sort().join(',')`). Au clic sur **« Enregistrer »**, `analyzeBoxsetDraftChanges` calcule **toutes** les dissolutions automatiques (coffret courant et/ou coffret(s) d'origine des films déplacés) et ouvre une confirmation **`ConfirmDialog`** (`Dissoudre le(s) coffret(s) ?`, ambre) avant d'appliquer, puis le `ConfirmDialog` de synchronisation des champs communs avec le **nombre final de films**, et enfin persiste le diff dans l'ordre sûr (**`sync` → `toAdd` → `toRemove`**).
       - **Onglet `Coffret` (`DvdAddModal.tsx`, films uniquement)** : bloc **`Réglages communs du coffret`** (nom optionnel `16px`, `Format`, `Code-barres (EAN)`, `DvdVisualLocationPicker`, multi-propriétaires), boutons rapides **`Copier prompt`** / **`Coller JSON`** (filtré sur les films), barre de recherche TMDB (`Ajouter`) et liste des films sans checkbox (miniature cliquable `DvdBatchPosterThumbnail` ouvrant **`DvdPosterPickerModal`**, bouton **`Modifier`** + icône poubelle avec `ConfirmDialog`, cartes doublons en rouge pastel uniforme sans `border-l-4` permettant de créer un exemplaire coffret en doublon après confirmation). Crée 1 ligne dans `dvd_boxsets` puis les films liés (`boxset_id`) avec dissolution automatique dès qu'un coffret retombe à `<= 1` film lors d'une suppression ou d'un détachement (`createDvdBoxsetWithMovies`, `createDvdBoxsetFromExistingMovies`, `syncDvdBoxset`, `addMovieToDvdBoxset`, `detachMovieFromDvdBoxset`, `deleteDvdBoxset`).
       - **Import JSON par lot (`items.length >= 2`)** : les doublons restent décochés par défaut avec **carte entière en rouge pastel** et bordure uniforme arrondie (`border border-red-300 dark:border-red-500/40 rounded-2xl`, même décochée), pastille rouge pastel **`Déjà dans la collection`** accompagnée d'un résumé compact de l'exemplaire existant (ex. `Blu-ray · Nicolas`), et badge compteur rouge **`X doublon(s)`** dans l'en-tête `Réglages communs du lot`. Si l'utilisateur recoche manuellement un ou plusieurs doublons, le bouton principal affiche **`Importer la sélection (N · X doublon(s))`** (style rouge/corail discret) et un `ConfirmDialog` est exigé avant d'importer.
       - Fallback ambre non bloquant **`Déjà dans la collection`** sur `title_fr` + `year` uniquement lorsqu'aucun doublon `tmdb_id` n'est détecté.
   - **Protection anti-perte (« dirty check », `unsavedChanges.ts` + `useUnsavedChanges.ts`)** : active sur la modale **Modifier**, **Ajouter manuel / JSON unique**, la **vue Lot** et la **sous-modale d'édition d'un élément de lot**. Inclut `tmdb_id` et les affiches de saisons dans le snapshot normalisé pour détecter tout pré-remplissage TMDB, et exclut `is_exact` (non éditable) pour éviter tout faux positif `isDirty` sur les anciennes fiches.
   - **Prompt Gemini allégé (`DVD_GEMINI_PROMPT`)** : demande uniquement l'identification et le support physique (`title_fr`, `title_original`, `year`, `media_type`, `format`, `note`), avec `INTERDICTION ABSOLUE` de fournir `poster_url`. `parseDvdGeminiJson` reste **100 % rétrocompatible** avec les anciens JSON complets.
   - **JSON Gemini — 1 seul élément (`items.length === 1`)** : enrichit automatiquement via TMDB puis bascule sur l'onglet **Manuel** pré-rempli avec bandeau discret *« Pré-rempli depuis le JSON — vérifie les infos avant d'enregistrer »* + bouton **`Annuler l'import`** (jamais d'ajout automatique en base ; repli propre sur les données Gemini si TMDB est absent ou en erreur).
   - **JSON Gemini — lot (`items.length >= 2`)** : reste sur la vue **Lot** (`src/lib/dvd/batchImport.ts`) avec file d'enrichissement TMDB **à concurrence limitée (3 requêtes max)** : barre de progression `Enrichissement TMDB : X / Y…`, **miniature d'affiche TMDB (`DvdBatchPosterThumbnail.tsx`, `aspect-[2/3] w-10 sm:w-12`)** placée entre la case à cocher et le bloc texte (skeleton pulsant pendant le chargement TMDB, fallback icône `Film`/`Tv` si absente ou en erreur, **clic ouvrant le sélecteur & zoom unifié `DvdPosterPickerModal.tsx`** avec mise à jour isolée de la fiche cliquée et `hasCustomMetadata: true`, sans cocher/décocher la ligne ni fermer la modale parente), badges par ligne (**`✓ TMDB`** vert, **`Vérifier`** ambre, **`Non trouvé`** gris, **`Erreur`** rouge ; badge vert `Affiche` supprimé car redondant), ligne secondaire tronquée sur 1 ligne (`line-clamp-1`), bouton **`Changer`** permettant de choisir un autre candidat TMDB en 1 tap, cases à cocher (**décochées automatiquement** sur les doublons `tmdb_id` ou `title_fr + year`), réglages communs, **protection `hasCustomLocation`** et **`hasCustomMetadata`** (si l'utilisateur modifie manuellement les métadonnées dans la sous-modale), et bouton **`Importer la sélection (N)`**.
   - **Robustesse Supabase (`getDvdSnapshot`)** : les erreurs PostgREST/Supabase sont toujours formatées en `Error` lisibles (`formatSupabaseError`, jamais `{}`). Si seule la table optionnelle `dvd_random_pool` est absente sur un projet Supabase existant, `/dvd` reste utilisable avec un bandeau d'avertissement ambre pointant vers `20261226_add_dvd_random_pool.sql`.
4. **`Étagères`** (`src/components/dvd/DvdShelvesTab.tsx`) :
   - Section prioritaire **« Sortis / Prêtés / Manquants »** en haut (films & saisons, chez qui, depuis quand et emplacement complet `Pièce · Étagère · Étage N`).
   - Hiérarchie **`Pièce → Étagère → Étage`** (préparant une future vue 3D par pièce) : les **Pièces** (`dvd_rooms`) apparaissent en sections principales (plus *« Sans pièce »* si besoin), puis leurs étagères classées de **`Étage N`** (haut) jusqu'à **`Étage 1`** (bas), avec compteur et titres cliquables (plus section physiques sans étagère).
5. **`Au hasard`** (`src/components/dvd/DvdRandomTab.tsx`) :
   - **Regroupement automatique des doublons `tmdb_id`** : dans les deux modes (`Sélection famille` et `Par critères`), les exemplaires partageant le même `tmdb_id` sont regroupés en une seule entrée affichant la **meilleure qualité** (`4K > Blu-ray > DVD > Streaming`).
   - Mode **Sélection famille** (pool collaboratif persisté via `dvd_random_pool`) : chacun peut ajouter/retirer 1 ou plusieurs œuvres depuis `Collection`, la fiche `/dvd/[id]` ou la recherche rapide (qui déduplique aussi par `tmdb_id`). Affiche les **compteurs par membre**, le support de l'exemplaire retenu, les **pastilles couleur/prénom** de qui a proposé chaque œuvre, un toggle **`Tirage équitable`** (1 chance par œuvre/groupe `tmdb_id` unique) vs **`Bonus doublon`** (additionne le poids de toutes les entrées regroupées sous le même `tmdb_id`, ex. 1 membre sur 4K + 1 membre sur Blu-ray = poids 2 affichant le 4K avec les pastilles des 2 membres), **`Tirer au sort parmi la sélection`**, **`Vider ma sélection`** et **`Tout vider`** (avec confirmation).
   - Mode **Par critères** (`Film` / `Série` / `Peu importe`, genres, langues, format, durée max, inclure/exclure `Streaming`, multi-sélection `Non vu par` consolidée par `tmdb_id`, compteur en direct des œuvres uniques retenues à la meilleure qualité, bouton `Tirer au sort`).
   - Carte résultat avec affiche, infos clés, pastilles des membres (mode `Sélection famille`), localisation/statut (`Pièce · Étagère · Étage N`), `Relancer`, `Ouvrir la fiche`, bouton rapide **`Vu`** et **`Noter / séance`**.
6. **`Listes`** (`src/components/dvd/DvdListsTab.tsx`) : deux systèmes **strictement séparés** (aucun mélange d'affichage, de tables, de requêtes ni de sélecteurs), pilotés en haut par un sélecteur segmenté **`Temporaires`** (`Clock`) | **`Permanentes`** (`Bookmark`) :
   - **Listes temporaires** (`dvd_temp_lists`, `dvd_temp_list_members`, `dvd_temp_list_items`) : visibles par tous les membres. Création (`+ Nouvelle liste temporaire`) avec nom (`16px`), **tous les membres cochés par défaut** et option `Masquer qui a ajouté les films` (`hide_authors`, décoché par défaut). **Paramètres (`Settings`)** modifiables **uniquement par le créateur (`owner_member_id`)** (renommer, `hide_authors`, membres). **Suppression (`Trash2`)** accessible à tous avec `ConfirmDialog`, nettoyant les 3 tables `dvd_temp_list*` sans toucher à `dvd_items` ni `dvd_perm_lists*`. Regroupement automatique des doublons d'un même `item_id` en **une seule carte** (`Ajouté par Marie, Paul` si `!hide_authors`, purement visuel et réversible). Toggle **`Simple` | `Détaillé`** mémorisé sous `dvd_temp_lists_view_mode`, bouton `Dices` (`dvd_random_pool`) et clic vers `/dvd/[id]`.
   - **Listes permanentes** (`dvd_perm_lists`, `dvd_perm_list_items`) : collections durables indépendantes (sans membres invités ni `hide_authors`), création (`+ Nouvelle liste permanente`), renommage, suppression avec `ConfirmDialog`, recherche rapide inline (`16px`), toggle **`Simple` | `Détaillé`** mémorisé sous la clé distincte `dvd_perm_lists_view_mode`, bouton `Dices` et clic vers `/dvd/[id]`.
7. **`Réglages`** (`src/components/dvd/DvdSettingsTab.tsx`) :
   - Édition des **4 membres** (nom, couleur, **PIN Wishlist 4 chiffres** optionnel : définir / modifier / retirer, `type="password"`, `inputMode="numeric"`, `16px`).
   - **Carte `Statistiques de la collection (Physique)`** (`computeMemberCollectionStats`) : tableau compact clair/sombre par profil + **`Famille / Commun`** + **`Total général`** (colonnes `Films`, `Séries (saisons)`, `Total`). Ignore les supports `streaming_only` ; chaque unité physique (film = `1`, saison effectivement en `physical` selon `season.ownership_type ?? item.ownership_type` = `1`, série sans saison en `physical` = `1`) compte **`+1`** chez **chacun** des membres listés dans `owner_member_ids` (avec héritage de `item.owner_member_ids` si `season.owner_member_ids` est vide, ou `Famille / Commun` si `[]`). Le **`Total général`** compte chaque unité physique **une seule fois** (sans double comptage), avec note discrète si des co-propriétés existent.
   - Gestion des **Pièces** (`dvd_rooms`) : créer, renommer, réordonner, supprimer (avec confirmation, passe les étagères dans *« Sans pièce »*).
   - Gestion des **étagères** (`dvd_locations`) regroupées par pièce : ajout, renommage, association/changement de pièce (*« Aucune pièce »* + `dvd_rooms`), `shelf_count` (`>= 1`, bornage automatique des étages existants si réduit), réordonnancement et suppression (avec confirmation).
   - **Apparence** : sélecteur `ThemeToggle` (`Clair` / `Sombre` / `Auto`) synchronisé avec tout le portail (`portal_theme`).
   - **Export / Import JSON** complet des 14 tables `dvd_*` (incluant `dvd_rooms`, `dvd_boxsets`, `dvd_random_pool`, les 5 tables `dvd_temp_list*` / `dvd_perm_list*` et `dvd_wishlist`, compatible Supabase & `localStorage`, rétrocompatible si absentes, avec confirmation avant écrasement).

8. **`Wishlist` familiale commune** (`src/components/dvd/DvdWishlistPinGate.tsx` & `src/components/dvd/DvdWishlistView.tsx`) :
   - **Protection PIN uniquement sur la Wishlist** : si le membre actif a défini un `wishlist_pin` à 4 chiffres et n'est pas encore déverrouillé dans `sessionStorage` (`dvd_wishlist_unlocked_${memberId}`), un écran PIN est affiché (avec erreur claire et bouton `Retour à la DVDthèque`). Sinon, la Wishlist s'ouvre directement avec un bandeau discret *« Définis un PIN à 4 chiffres dans Réglages pour protéger tes surprises »*. Changer de membre actif dans la `DVDthèque` ne demande **jamais** de PIN mais re-verrouille automatiquement la Wishlist.
   - **Règle secrète « Acheté · Chut »** (`getWishlistItemVisibility`) :
     - Pour les **autres membres** (`activeMemberId !== item.added_by_member_id`) : bouton **`Acheté ?` / `Acheté ✓`** (vue `Images`) ou **`Déjà acheté` / `Acheté ✓`** (vue `Liste détaillée`, à côté de `Transférer`) ; si acheté, carte entière grisée (`opacity-60 grayscale`, affiche incluse) avec badge **`Acheté · Chut`** et pastille/prénom de `purchased_by_member_id`.
     - Pour **celui qui a ajouté l'article** (`activeMemberId === item.added_by_member_id`) : **aucun** grisé, **aucun** badge, **aucun** acheteur, **aucun** bouton `Déjà acheté` et **aucun** masquage par `Masquer les achetés`.
   - **Ajout / Modification avec recherche TMDB & JSON Gemini (partagés avec `DvdAddModal`)** :
     - **Barre de recherche rapide TMDB réutilisable (`DvdTmdbSearchBar.tsx`)** (`16px`, debounce 300 ms, filtrée sur `Film` / `Série`, `/api/tmdb/search` & `/api/tmdb/details`) placée sous le sélecteur `Film | Série` : pré-remplit les métadonnées et `poster_url` (`fr` → `en` → défaut) sans **jamais** écraser `priority`, `format_wanted` ni `note` (dégradation propre si TMDB est absent ou en erreur).
     - **JSON Gemini (`Manuel | JSON Gemini`, `DVD_GEMINI_PROMPT` / `parseDvdGeminiJson`)** :
       - **1 seul élément (`items.length === 1`)** : enrichissement TMDB automatique puis bascule vers le formulaire manuel avec le bandeau *« Pré-rempli depuis le JSON — vérifie les infos avant d'enregistrer »*, badges `✓ TMDB` / `Vérifier`, bouton **`Changer`** (sélecteur de candidat TMDB en 1 tap sans écraser `priority`, `format_wanted` ni `note`) et bouton **`Annuler l'import`**.
       - **Lot (`items.length >= 2`)** : file d'enrichissement TMDB **à concurrence limitée (3 requêtes max)** réutilisant `src/lib/dvd/batchImport.ts` — barre de progression `Enrichissement TMDB : X / Y…`, **miniature d'affiche TMDB (`DvdBatchPosterThumbnail.tsx`, `aspect-[2/3] w-10 sm:w-12`)** placée entre la case à cocher et le bloc texte (skeleton pulsant pendant le chargement TMDB, fallback icône `Film`/`Tv` si absente ou en erreur, **clic ouvrant le sélecteur & zoom unifié `DvdPosterPickerModal.tsx`** avec mise à jour isolée de la fiche cliquée et `hasCustomMetadata: true`, sans cocher/décocher la ligne), badges par ligne (**`✓ TMDB`** vert, **`Vérifier`** ambre, **`Non trouvé`** gris, **`Erreur`** rouge ; badge vert `Affiche` supprimé car redondant), ligne secondaire tronquée sur 1 ligne (`line-clamp-1`), bouton **`Changer`** avec recherche TMDB inline (`16px`), sous-modale **`Modifier`** par élément avec protection **`hasCustomMetadata`**, cases à cocher **décochées automatiquement** pour les doublons de la **collection (`dvd_items`, priorité `tmdb_id`) ou déjà dans la Wishlist**, réglages communs `Format souhaité` et `Priorité`, et bouton **`Ajouter la sélection à la wishlist (N)`**.
     - Formulaire aligné sur la même structure en cartes (`16px`) : sélecteur principal **`Film` | `Série`** (adaptant `Réalisateur`/`Créateur` et `Durée (min)`/`Durée / ép. (min)`), **Carte 1 `Identité`** (affiche `2:3` cliquable ouvrant **`DvdPosterPickerModal`** + URL à gauche, titres/année/durée/réalisateur/langues à droite), **Carte 2 `Souhait`** (`Priorité` `Normale` | `Prioritaire` ambre `#f59e0b`, pills `Format souhaité` `DVD` / `Blu-ray` / `4K` / `Peu importe`, et sélecteur éditable **`Demandé par`** `added_by_member_id` avec défaut `activeMemberId` à la création ; garde-fou anti-spoiler conservé si modifié vers `purchased_by_member_id`), **Carte 3 `Détails & Casting`** (accordéon repliable avec `Synopsis`, `Genres`, `Acteurs` réordonnables `← →`), **Carte 4 `Note courte`**, et avertissement ambre non bloquant *« Déjà dans la collection »* (priorité `tmdb_id` si renseigné en mémoire, sinon `title_fr + year` ; aucune colonne ajoutée à `dvd_wishlist`).
   - **Actions, Recherche, Tri & Panneau `Filtres`** : bouton principal plein largeur **`+ Ajouter à la wishlist`** (`min-h-[48px]`, seul bouton jaune vif `#f59e0b`) placé tout en haut au-dessus de la recherche instantanée (`title_fr`, `title_original`, `director`, `cast_members`, `genres`, `note`). Rangée compacte : toggle **`Images` | `Liste détaillée`** (`dvd_wishlist_view_mode`, état actif en **ambre pastel**), tri **`Plus récents`** (défaut) / **`Plus anciens`** / **`Titre A → Z`** / **`Année de sortie ↓`** (années manquantes en bas) et bouton icône **`Filtres`** (`SlidersHorizontal`, fermé par défaut, compteur si actif, ambre pastel) ouvrant le panneau contenant le toggle anti-spoiler **`Masquer les achetés`** (désactivé par défaut, ne masque **jamais** les articles ajoutés par le membre actif) et les pills **`Demandé par`** (`Tous` / `Demandé par [membre]`). Affiches `aspect-[2/3] overflow-hidden` calées en haut (`self-start shrink-0 w-20 sm:w-24`) sans bande blanche. Chaque carte (vues `Images` et `Liste détaillée`) est **cliquable** et ouvre la page de détail dédiée **`/dvd/wishlist/[id]`** (`e.stopPropagation()` sur les boutons rapides). **`Supprimer`** ouvert à tous avec `ConfirmDialog`. **`Transférer`** (ambre pastel) toujours visible pour tout le monde (sans avertissement anti-spoiler) : ouvre `DvdAddModal` pré-rempli avec toutes les métadonnées et retire l'article de `dvd_wishlist` uniquement après enregistrement réussi dans `dvd_items`.
   - **Page de détail dédiée `/dvd/wishlist/[id]`** (`src/app/dvd/wishlist/[id]/page.tsx` & `DvdWishlistDetailPageClient.tsx`, formulaire partagé `DvdWishlistFormFields.tsx`) : route dynamique Next.js 15 réaffirmant `metadata.manifest = '/dvd/manifest.webmanifest'`, sans barre basse ni sidebar, protégée par `DvdWishlistPinGate` uniquement si le membre actif a défini un PIN. Header `sticky top-0` avec retour `←` (vers `/dvd?section=wishlist` synchronisé dans `DvdShell`), titre centré, boutons **`Modifier`** (modale locale avec recherche TMDB — aucune barre TMDB sur la page de consultation) et **`Supprimer`** (`ConfirmDialog`). Mise en page 1 col mobile / 2 cols desktop (`md:grid-cols-[280px_1fr]`) : affiche `2:3` + **`Transférer`** (ambre pastel → `/dvd`) + **`Déjà acheté` / `Acheté ✓`** (uniquement si autorisé par `getWishlistItemVisibility`) à gauche ; avertissement non bloquant `Déjà dans la collection` (lien vers `/dvd/[id]`), badge `Acheté · Chut` (uniquement pour les autres membres), badges (`Film`/`Série`, format, `Prioritaire`, `Demandé par`), titre/année/durée, réalisateur/créateur & langues, synopsis complet, genres/casting complet et note courte à droite.

### Base de données Supabase (`20261226_create_dvd_tables.sql`, `20261226_add_dvd_random_pool.sql`, `20261226_add_dvd_rooms.sql`, `20261226_add_dvd_watch_reviews.sql`, `20261227_add_dvd_lists.sql`, `20261227_add_dvd_wishlist.sql`, `20261227_extend_dvd_wishlist.sql`, `20261228_add_dvd_owner_member_id.sql`, `20261228_migrate_dvd_owner_member_ids.sql`, `20261231_add_dvd_season_ownership_type.sql`, `20261231_add_dvd_boxsets.sql`) & fallback `localStorage`
- **14 tables préfixées `dvd_*`** (RLS permissive V1 + `GRANT SELECT, INSERT, UPDATE, DELETE` aux rôles `anon, authenticated`) :
  - `public.dvd_members` (`id`, `name`, `color`, `wishlist_pin` 4 chiffres nullable, `created_at`) — seed automatique de `Membre 1` à `Membre 4` si vide.
  - `public.dvd_rooms` (`id`, `name`, `sort_order`, `created_at`).
  - `public.dvd_locations` (`id`, `room_id` nullable FK → `dvd_rooms(id) ON DELETE SET NULL`, `name`, `shelf_count >= 1`, `sort_order`, `created_at`).
  - `public.dvd_boxsets` (`id`, `name` nullable, `format` nullable, `barcode` nullable, `location_id` nullable FK → `dvd_locations(id) ON DELETE SET NULL`, `shelf_level` nullable, `owner_member_ids` `UUID[] NOT NULL DEFAULT '{}'`, `note` nullable, `created_at`).
  - `public.dvd_items` (`id`, `media_type`, `ownership_type`, `source_note`, `title_fr`, `title_original`, `year`, `director`, `cast_members[]`, `genres[]`, `duration_min`, `format`, `languages[]`, `synopsis`, `poster_url`, `tmdb_id`, `barcode`, `location_id`, `shelf_level`, `shelf_order`, `boxset_id` nullable FK → `dvd_boxsets(id) ON DELETE SET NULL`, `presence_status` *(retiré des formulaires : `'on_shelf'` à la création, préservé en modification, éditable inline sur `/dvd/[id]`)*, `loaned_to`, `loaned_at`, `owner_member_ids` `UUID[] NOT NULL DEFAULT '{}'` *(multi-propriétaires, `[]` = `Famille / Commun`)*, `is_exact` *(colonne conservée, non exposée dans l'UI et forcée à `true` à chaque écriture)*, `note`, `created_at`, `updated_at`).
  - `public.dvd_seasons` (`id`, `item_id` CASCADE, `season_number`, `episode_count`, `year`, `poster_url`, `ownership_type` nullable `CHECK ('physical', 'streaming_only')` *(hérite de `dvd_items.ownership_type` si `NULL`)*, surcharges optionnelles `location_id`, `shelf_level`, `presence_status`, `loaned_to`, `loaned_at`, `owner_member_ids` `UUID[] NOT NULL DEFAULT '{}'`, `UNIQUE (item_id, season_number)`).
  - `public.dvd_watches` (`id`, `item_id` CASCADE, `season_id` CASCADE nullable, `episode_number` nullable, `member_id` CASCADE, `watched_date` nullable, `rating` 1..5 nullable, `comment`, `logged_by_member_id` nullable FK → `dvd_members(id) ON DELETE SET NULL`, `review_prompt_dismissed` DEFAULT `false`, `created_at`).
  - `public.dvd_random_pool` (`id`, `item_id` CASCADE, `member_id` CASCADE, `created_at`, `UNIQUE (item_id, member_id)`).
  - **Listes temporaires** : `public.dvd_temp_lists` (`id`, `name`, `owner_member_id`, `hide_authors`, `created_at`), `public.dvd_temp_list_members` (`PK (list_id, member_id)`), `public.dvd_temp_list_items` (`id`, `list_id`, `item_id`, `added_by_member_id`, `created_at`, `UNIQUE (list_id, item_id, added_by_member_id)`).
  - **Listes permanentes** : `public.dvd_perm_lists` (`id`, `name`, `owner_member_id`, `created_at`), `public.dvd_perm_list_items` (`id`, `list_id`, `item_id`, `added_by_member_id`, `created_at`, `UNIQUE (list_id, item_id)`).
  - **Wishlist** : `public.dvd_wishlist` (`id`, `title_fr`, `title_original`, `media_type`, `year`, `director`, `cast_members[]`, `genres[]`, `duration_min`, `languages[]`, `poster_url`, `synopsis`, `format_wanted`, `priority` `'normal'|'high'`, `added_by_member_id`, `is_purchased`, `purchased_by_member_id`, `purchased_at`, `note`, `created_at`).
- **Index** : `idx_dvd_locations_room_id`, `idx_dvd_boxsets_location_id`, `idx_dvd_items_boxset_id`, `idx_dvd_items_media_presence`, `dvd_items_owner_member_ids_idx` (GIN), `idx_dvd_seasons_item_id`, `dvd_seasons_owner_member_ids_idx` (GIN), `idx_dvd_watches_item_member`, `idx_dvd_watches_member_review`, `idx_dvd_random_pool_item_member`, `idx_dvd_temp_list_members_list_id`, `idx_dvd_temp_list_items_list_id`, `idx_dvd_perm_list_items_list_id`, `idx_dvd_wishlist_created_at`.
- **Fallback `localStorage`** (`src/lib/dvd/dataStore.ts`, clé dédiée **`dvd_local_db_v1`**) : parité complète sans configuration Supabase (protégé SSR via `hasBrowserStorage()`).

### Cache hors ligne IndexedDB, affichage immédiat & synchro incrémentale (`20261231_add_dvd_sync_meta.sql`, `src/lib/dvd/offlineCache.ts`, `src/lib/dvd/useDvdSync.ts`, `src/components/dvd/DvdSkeletons.tsx`)
- **Horodatage côté base (`public.dvd_sync_meta`)** : table à 1 seule ligne (`id = 1`, `updated_at TIMESTAMPTZ`) avec RLS permissive V1, `GRANT` `anon/authenticated`, fonction trigger `public.bump_dvd_sync_meta()` et **13 triggers `AFTER INSERT OR UPDATE OR DELETE FOR EACH STATEMENT`** idempotents sur `dvd_members`, `dvd_rooms`, `dvd_locations`, `dvd_boxsets`, `dvd_items`, `dvd_seasons`, `dvd_watches`, `dvd_random_pool`, `dvd_temp_lists`, `dvd_temp_list_members`, `dvd_temp_list_items`, `dvd_perm_lists`, `dvd_perm_list_items`. **`dvd_wishlist`** et **`dvd_sync_meta`** sont **strictement exclues** des triggers.
- **Cache mémoire (RAM) module-level (`memoryCache`)** : conserve le dernier snapshot chargé (**sans jamais y stocker `wishlist`** en mode Supabase) pour un rendu immédiat à `0 ms` lors des allers-retours SPA `/dvd` ↔ `/dvd/[id]` (`loading = false` dès l'initialisation). Mis à jour à chaque lecture IndexedDB, synchro Supabase réussie et mutation locale.
- **Cache natif IndexedDB (`dvd_offline_cache_db` v1, store `snapshots`, clé `dvd_cache_v1`)** : API native sans librairie externe, protégée SSR et silencieuse si indisponible/purgée, **strictement séparée** de `dvd_local_db_v1`. **`wishlist` est systématiquement retirée** (`stripWishlistFromSnapshot` à l'écriture et `wishlist: []` forcé à l'hydratation).
- **Stratégie Stale-While-Revalidate & synchro silencieuse (mode Supabase uniquement)** : affichage immédiat depuis `memoryCache` ou IndexedDB (sans jamais attendre Supabase ni repasser `loading = true`), puis micro-requête silencieuse `SELECT updated_at FROM dvd_sync_meta WHERE id = 1 LIMIT 1` en arrière-plan (repli propre vers `getDvdSnapshot()` si la table est absente ; **0 requête supplémentaire** si `updated_at` identique ; téléchargement complet et ajout des nouveaux titres à la volée sinon). Un discret spinner `Loader2` non bloquant s'affiche dans l'en-tête mobile, la sidebar desktop et `/dvd/[id]` pendant `isSyncing` (aucun overlay). Reconnexion automatique via `online` / `offline` / `visibilitychange`, et action manuelle **`Forcer la synchro`** dans `Réglages`.
- **Skeletons de chargement (1re visite / `F5`)** : le texte *« Initialisation de la DVDthèque… »* (`src/app/dvd/page.tsx` et `DvdShell.tsx`) et *« Chargement de la fiche… »* (`DvdDetailPageClient.tsx`) sont remplacés par `DvdCollectionPageSkeleton` (silhouette barre de filtres + grille de 12 affiches `aspect-[2/3]` `animate-pulse`) et `DvdDetailPageSkeleton`, compatibles **Clair / Sombre / Auto**.
- **Service Worker léger dédié (`public/dvd-sw.js`, `DvdServiceWorkerRegister.tsx`)** : enregistré uniquement en **production** (`process.env.NODE_ENV === 'production'`) avec le scope **`/dvd`** depuis `src/app/dvd/layout.tsx` (inactif en dev). Cache versionné `dvd-shell-v1` : pré-cache tolérant (`Promise.allSettled`) de `/dvd`, `/dvd-icon.svg`, `/dvd-icon-maskable.svg` et `/dvd/manifest.webmanifest` à `install`, nettoyage des anciens caches `dvd-shell-*` à `activate`, **Cache-First** sur `/_next/static/*`, **Network-First avec fallback cache** (URL exacte puis `/dvd`) sur les vraies navigations HTML (`request.mode === 'navigate'`), et **Stale-While-Revalidate** sur le manifest et les icônes `/dvd*`. **Exclusions strictes** : `image.tmdb.org`, `*.supabase.co`, `/api/*`, `/dvd/wishlist` / `/dvd/wishlist/*`, requêtes techniques Next.js `_rsc` / `rsc` et méthodes non-`GET`.
- **Mode hors ligne (`isOffline === true`)** :
  - **En ligne** : aucun badge dans les en-têtes `/dvd` et `/dvd/[id]`.
  - **Hors ligne** : badge/bouton discret ambre **`Hors ligne`** (`WifiOff`, infos de consultation locale + bouton `Réessayer la connexion`) dans l'en-tête mobile, la sidebar desktop et `/dvd/[id]`, ainsi que l'état **`En ligne` / `Hors ligne`**, la date de dernière synchro et **`Forcer la synchro`** dans `Réglages`.
  - **Écritures bloquées grisées** (`disabled opacity-50 cursor-not-allowed`) avec le bandeau/message unifié *« Vous ne pouvez pas modifier en mode hors ligne. »* dans `Collection`, `/dvd/[id]`, `Au hasard` (le tirage en lecture reste possible), `Listes`, `DvdReviewPromptBanner` et `Réglages` (membres, pièces, étagères, import JSON ; l'export JSON depuis le cache sans wishlist et le thème restent accessibles).
  - **Wishlist strictement bloquée hors ligne** : `DvdWishlistPinGate`, `DvdWishlistView` et `/dvd/wishlist/[id]` affichent un écran dédié (*« La Wishlist n'est pas disponible en mode hors ligne. »* + *« Retour à la DVDthèque »*) et ne lisent ni ne stockent jamais de données wishlist dans IndexedDB.

---

## 8. Sous-application 3 : Sauvegardes Portail (`/backup`, accent `#38bdf8`)

Sous-application PWA autonome et totalement isolée (**aucun lien, bouton ni redirection vers `/`, `/nutrition` ou `/dvd`**), protégée par `NEXT_PUBLIC_FAMILY_PIN` si défini (via `src/app/layout.tsx`), responsive mobile PWA (`font-size: 16px`, safe-area iOS) et desktop (`max-w-4xl` centré). Compatible **Supabase** et **fallback `localStorage`** (`suivi_local_db_v1` et `dvd_local_db_v1`).

### Architecture & Transfert paginé (`src/lib/supabaseTransfer.ts` & `src/lib/backup.ts`)
- **`fetchAllRows(table, orderColumns)`** : lit toutes les lignes par blocs de **1 000** via `.range(from, to)` avec tri déterministe (`id`, ou `['profile_id', 'local_date']` pour `quest_day_settings`) jusqu'à un bloc incomplet — empêche toute troncature silencieuse sur `meal_items`, `meals`, `dvd_watches`, etc. Également utilisé par `exportAllData` (`/nutrition`) et `exportDvdData` (`/dvd`, en ignorant proprement `dvd_rooms` et `dvd_random_pool` avec avertissement console si absentes).
- **`insertInChunks(table, rows, chunkSize = 300)`** et **`upsertInChunks(table, rows, onConflict, chunkSize = 300)`** : envoi par lots de **300 lignes** pour éviter les timeouts / payloads trop volumineux lors de restaurations importantes, avec déduplication intra-lot sur la clé de conflit pour `upsertInChunks`.

### Format JSON unifié / séparé & rétrocompatibilité
- **Export unifié** (`portail-famille-backup-YYYY-MM-DD.json`) : enveloppe `backup_version: 1`, `app: 'portail-famille'`, `exported_at`, `storage_mode`, `meta.counts` (`nutrition` et/ou `dvd`), et sections `nutrition` (8 tables) / `dvd` (14 tables, dont `dvd_boxsets`, les 5 tables `dvd_temp_list*` / `dvd_perm_list*` et `dvd_wishlist` optionnelles pour la rétrocompatibilité).
- **Exports séparés** :
  - Nutrition seule → `nutrition-backup-YYYY-MM-DD.json` (`nutrition` + `meta.counts.nutrition`).
  - DVDthèque seule → `dvd-backup-YYYY-MM-DD.json` (`dvd` + `meta.counts.dvd`).
- **Détection automatique à l'import (`parseBackupFile`)** : reconnaît les exports unifiés `portail-famille`, séparés `nutrition` / `dvd`, et les **anciens exports individuels** générés depuis `Quête → Réglages` (`/nutrition`) ou `Réglages` (`/dvd`). Rejette proprement tout fichier invalide avec un message d'erreur explicite.

### Restauration sécurisée (`Fusion (upsert)` vs `Remplacement complet`)
- **Validation préalable obligatoire en mémoire** avant toute écriture ou suppression : structure, types, nombres finis, **intégrité des clés étrangères** des sections cochées, et validation stricte de `dvd_seasons[].ownership_type` (`'physical'`, `'streaming_only'` ou `null` ; valeur absente sur les anciens exports normalisée en `null` / héritée de `dvd_items.ownership_type`, toute autre valeur rejetée explicitement sur `/backup` comme dans l'import direct `/dvd`).
- **Mode `Fusion (upsert)`** : aucune suppression ; ajout/mise à jour par lots (`upsertInChunks`) dans l'ordre parents → enfants (préservant notamment `dvd_seasons.ownership_type` lors des bascules `streaming_only ↔ physical ↔ null`) avec les clés de conflit adaptées :
  - `quest_day_settings` : `profile_id,local_date`
  - `dvd_seasons` : `item_id,season_number`
  - `dvd_random_pool` : `item_id,member_id`
  - `dvd_temp_list_members` : `list_id,member_id`
  - `dvd_temp_list_items` : `list_id,item_id,added_by_member_id`
  - `dvd_perm_list_items` : `list_id,item_id`
  - Toutes les autres tables : `id`
  - Parité complète en mode `localStorage` (fusion par clé primaire / contrainte d'unicité sans toucher à la section non cochée).
- **Mode `Remplacement complet`** : supprime d'abord les lignes existantes des sections cochées (enfants → parents), puis insère par lots (`insertInChunks`) dans l'ordre parents → enfants (sans toucher à la section non cochée).

### Interface (`src/components/backup/BackupClient.tsx`)
1. **En-tête** : titre *« Sauvegardes Portail »*, sélecteur compact de thème (`ThemeToggle`), badge du mode actif (`Supabase connecté` / `Mode local`), et date de la dernière sauvegarde réussie (`portal_last_backup_at` en `localStorage`) avec badge couleur (vert `< 7 j`, ambre `>= 7 j`, gris si jamais fait).
2. **Section 1 — État actuel des données** : 2 cartes côte à côte sur desktop (`grid-cols-1 md:grid-cols-2`) affichant le nombre exact de lignes (`count: 'exact', head: true` sur Supabase) pour les 8 tables Nutrition et les 14 tables DVDthèque + bouton **`Actualiser les compteurs`**.
3. **Section 2 — Exporter en JSON** : cases à cocher cochées par défaut (`Suivi Nutrition & Quête (8 tables)` et `DVDthèque Famille (14 tables)`), bouton principal dynamique **`Télécharger la sauvegarde (.json)`**, boutons rapides **`Nutrition seule`** / **`DVDthèque seule`** et option **`Copier le JSON`**.
4. **Section 3 — Restaurer depuis un fichier JSON** : sélecteur `<input type="file" accept=".json,application/json">` avec glisser-déposer desktop / sélecteur natif mobile, aperçu avant action (format détecté, date d'export, compteurs par table comparés à `meta.counts` avec alerte en cas d'écart, cases à cocher des sections), segmented control **`Fusion (upsert)`** vs **`Remplacement complet`**, confirmation obligatoire via `ConfirmDialog` (avertissement rouge explicite en mode remplacement, ton cyan `#38bdf8` en mode fusion), barre de progression en direct, résumé final et rechargement automatique des compteurs.

---

## 9. Configuration, Scripts & Déploiement

### Variables d'environnement (`.env.local` / Vercel)
Voir `.env.local.example` :
```env
NEXT_PUBLIC_SUPABASE_URL=https://votre-projet.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_...   # Clé publique Publishable ou anon legacy (JAMAIS sb_secret_...)
NEXT_PUBLIC_FAMILY_PIN=                            # Optionnel : code PIN 4 chiffres
TMDB_API_KEY=                                      # Optionnel (serveur uniquement) : clé API TMDB v3 ou token Bearer v4
```

### Commandes utiles
| Commande | Description |
| :--- | :--- |
| `npm run dev` | Démarre le serveur de développement Next.js |
| `npm test` | Exécute les tests unitaires métier, PWA, thème, DVDthèque, cache hors ligne DVD, TMDB & Sauvegardes (`src/lib/__tests__/domain.test.ts`, `pwa.test.ts`, `theme.test.ts`, `dvd.test.ts`, `dvdOfflineCache.test.ts`, `tmdb.test.ts`, `backup.test.ts`) |
| `npm run typecheck` | Vérification TypeScript stricte (`tsc --noEmit`) |
| `npm run build` | Compile le build de production optimisé pour Vercel |
| `npm run start` | Lance le serveur de production après `npm run build` |

### Déploiement Supabase + Vercel
1. Créer un projet Supabase et exécuter l'intégralité de `supabase/schema.sql` dans le **SQL Editor** (sur une base déjà existante, exécuter `supabase/migrations/20261222_add_sugar_source_macro_targets_and_trends.sql` puis `supabase/migrations/20261223_add_food_default_quantity.sql`). Pour activer **DVDthèque Famille (`/dvd`)**, exécuter également `supabase/migrations/20261226_create_dvd_tables.sql` (ou, si la base DVD existe déjà sans la table du pool collaboratif, exécuter `supabase/migrations/20261226_add_dvd_random_pool.sql`).
2. Importer le dépôt sur Vercel et configurer `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (**clé publique uniquement**) et optionnellement `NEXT_PUBLIC_FAMILY_PIN`.
3. Déployer : sur iOS/Android, ouvrir `/` pour choisir une application (ou ouvrir directement `/nutrition`), puis choisir *Sur l'écran d'accueil* pour installer chaque sous-app en PWA autonome.
