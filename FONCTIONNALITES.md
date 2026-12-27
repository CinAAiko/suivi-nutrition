# Portail Famille & Suivi Nutrition & Quête — Documentation complète des fonctionnalités

Portail personnel et familial **multi-applications PWA mobile-first** en mode sombre :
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
| **Isolation des sous-apps** | `/nutrition`, `/dvd` et `/backup` sont totalement autonomes : **aucun lien, bouton ni redirection de retour vers `/` ni entre sous-apps**. Clés `localStorage` de `/nutrition` (`suivi_local_db_v1`, `suivi_active_profile_id`, `suivi_family_pin_unlocked`), clés dédiées de `/dvd` (`dvd_local_db_v1`, `dvd_active_member_id`) et horodatage de sauvegarde `/backup` (`portal_last_backup_at`). |
| **PWA & iOS** | Helper `src/lib/pwa.ts` (`createSubAppManifest`, `createManifestResponse`, `display: 'standalone'`). Manifest minimal global `src/app/manifest.ts` pour `/` (`id: '/'`, `start_url: '/'`, `scope: '/'`, `short_name: 'Famille'`). Sous-app `/nutrition` : `src/app/nutrition/layout.tsx` (`manifest: '/nutrition/manifest.webmanifest'`, `appleWebApp` `title: 'Nutrition'`), `src/app/nutrition/manifest.webmanifest/route.ts` et réaffirmation dans `src/app/nutrition/page.tsx`. Sous-app `/dvd` : `src/app/dvd/layout.tsx` (`title: 'DVDthèque Famille'`, `manifest: '/dvd/manifest.webmanifest'`, `appleWebApp` `capable: true`, `title: 'DVDthèque'`, `statusBarStyle: 'black-translucent'`), `src/app/dvd/manifest.webmanifest/route.ts` (`id: '/dvd'`, `start_url: '/dvd'`, `scope: '/dvd'`, `theme_color: '#09090b'`) et réaffirmation de `metadata.manifest` dans `src/app/dvd/page.tsx`. Sous-app `/backup` : `src/app/backup/layout.tsx` (`title: 'Sauvegardes Portail'`, `manifest: '/backup/manifest.webmanifest'`, `appleWebApp` `capable: true`, `title: 'Sauvegardes'`, `statusBarStyle: 'black-translucent'`), `src/app/backup/manifest.webmanifest/route.ts` (`id: '/backup'`, `start_url: '/backup'`, `scope: '/backup'`, `theme_color: '#09090b'`) et réaffirmation de `metadata.manifest` dans `src/app/backup/page.tsx`. `src/app/layout.tsx` ne conserve que le global (`globals.css`, viewport, fond `#09090b`, anti-zoom Safari iOS `font-size: 16px`, `PinGate`). Icônes SVG (`public/icon.svg`, `public/icon-maskable.svg`), `inputMode` adapté et safe-area `pb-[calc(env(safe-area-inset-bottom)+1rem)]`. |
| **Design System** | Fond `#09090b`, cartes `#121216`, bordures `#27272a`, coins `rounded-2xl` / `rounded-3xl`, barre basse flottante glassmorphism (`backdrop-blur-md`) |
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
Permet de composer et d'enregistrer un repas :
1. **Mini-bandeau calorique discret** (en haut si le profil est configuré) : affiche en direct `Ingéré aujourd'hui : X / Y kcal · reste Z kcal` (ou `+Z kcal de surplus` si le socle est dépassé).
2. **Date & Heure** : sélecteur `local_date` (peut être pré-rempli depuis le bouton `+ Ajouter un repas à cette date` du `Bilan`), sélecteur d'heure (`HH:mm`), et bouton vert circulaire de remise à l'heure actuelle.
3. **Zone `Composer mon repas`** :
   - **Import JSON multi-aliments d'un repas complet** (barre dédiée dans l'en-tête, distincte des boutons IA du mode `Manuel`) :
     - **`Copier prompt repas`** : copie un prompt strict (`AI_MEAL_JSON_PROMPT`) demandant un objet JSON brut `{ "meal_name": "...", "items": [...] }` avec **uniquement** les 8 macronutriments (valeurs pour `100 g/ml` par défaut, `per_unit` uniquement si nécessaire), **règle d'estimation haute réaliste** (anti sous-estimation sur `quantity`, `calories`, `carbs`, `sugars`, `fat`, `saturated_fat`, `salt` ; prudente sur `protein`/`fiber`), `sugar_source`, `is_exact`, et **ligne conditionnelle d'huile de cuisson (15 g olive estimée)** uniquement pour les cuissons grasses non spécifiées.
     - **`Coller repas JSON`** : lit le presse-papiers ou ouvre la modale de collage manuel (`font-size: 16px` anti-zoom Safari iOS), supprime d'éventuelles balises markdown ```` ```json ````, valide strictement chaque champ (`parseMealJsonImport`, cohérence `ref_basis`/`unit`, rejet explicite d'un JSON d'aliment unique), ignore `categories` si présent et défaut `sugar_source` à `'added'` et `is_exact` à `false`.
     - **Ajout à la suite & sans perte** : ajoute toujours les aliments importés à la suite du brouillon existant (jamais de remplacement, IDs locaux uniques, aucun lien `food_id`/`recipe_id`, jamais ajouté automatiquement au catalogue `foods` ni enregistré en base), conserve `Titre du repas` / `Note` / date / heure si déjà renseignés (remplit le titre uniquement s'il est vide), propage `is_exact = false` dès qu'un aliment importé est estimé, et préserve `baseQuantity` / `baseMacros` pour tout recalcul ultérieur au prorata.
   - État vide dédié si aucun aliment n'est ajouté.
   - Chaque ligne affiche le nom, le badge `✓ Sûr` ou `Estimation`, les macros compactes, un champ d'édition rapide de quantité en `16px` (supporte la virgule décimale française `,` et les saisies intermédiaires `""`/`"15,"` sans perte d'ancre grâce à `updateDraftItemQuantity`), un **bouton crayon `Éditer macros`** (modale `EditItemMacrosModal.tsx`) et un bouton de suppression.
   - **Édition directe des 8 macronutriments (`EditItemMacrosModal.tsx`)** : ancre interne normalisée (`/100` pour `g`/`ml`, `/1` pour `unité`/`portion`), toggle **`Recalculer au prorata`** (activé par défaut), aperçu discret de référence (`Réf. / 100 g`), garde-fou automatique lors d'un changement d'unité `{g, ml}` ↔ `{unité, portion}`, sélecteur `Solide` / `Boisson`, **import JSON IA ciblé** (`Copier prompt` / `Coller JSON` 11 clés, conversion silencieuse `'liquid'` → `'drink'`, contrôle de compatibilité `ref_basis` / unité) avec snapshot et bouton **`Annuler l'import`**. Retourne `food_type`, `baseQuantity` et `baseMacros` à l'appelant pour garantir la continuité avec le champ quantité rapide (avec la mention *« Ajustement pour cette entrée uniquement (ne modifie pas le catalogue). »* si liée à `foods`).
   - **Recalcul sans perte** : `applyManualMacroEdit`, `updateDraftItemQuantity`, `resolveItemMacroAnchor` et `rescaleItemMacros` conservent `baseQuantity` et `baseMacros` afin que vider un champ (`0`) ou modifier une macro puis ajuster la quantité recalcule toujours au prorata exact.
4. **Sélecteur de source à 3 modes** + **Segmented control Précision** (`Valeur Exacte` vs `Estimation (IA / Café...)`) :
   - **`Catalogue`** (aliments et recettes partagés) :
     - Recherche instantanée, pills de filtre (`Tous`, `Recettes`, `Protéiné`, `Plaisir Solide`, `Plaisir Boisson`, `Repas`) et badge de **portion par défaut** entre crochets (`[250ml · 1 canette]`, `[30g]`) si renseignée, avec pré-remplissage automatique de la quantité via `getDefaultQuantityForFood(food)` et calcul immédiat au prorata.
     - État vide avec raccourcis vers `Ouvrir Aliments`, `Aller à Manuel` et `Ouvrir Recettes`.
     - Édition rapide d'un aliment partagé via l'icône crayon (modale `EditFoodModal` / `FoodFormModal`, avec cases optionnelles de mise à jour en cascade).
     - Pour une **recette** : choix de la quantité en `portion` ou en `g` / `ml` (si un poids total est renseigné), plus option **« Décomposer les ingrédients »** pour insérer chaque ingrédient individuellement et ajuster un dosage.
   - **`Manuel`** (saisie libre) :
     - Nom, toggle `Solide (g)` / `Boisson (ml)`, quantité + unité (`g`, `ml`, `unité`), base de référence (`100g/ml` vs `1 Unité`).
     - Grille 2 colonnes des **8 macronutriments** avec bordures colorées.
     - Encart orange/brun **`APPORTS TOTAUX CALCULÉS AU PRO RATA`** mis à jour en temps réel.
     - Case à cocher optionnelle `Enregistrer aussi dans le catalogue partagé` (avec pills de catégories + champs optionnels **`Quantité par défaut`** et **`Mini-label portion`**, pré-remplis depuis le JSON si présents).
     - **Outils IA / JSON** :
       - `Copier prompt` : copie un prompt strict demandant **uniquement** un objet JSON de 15 clés (`name`, `food_type` strictement `solid`/`drink`, `ref_basis`, `sugar_source`, `categories`, `default_quantity`, `default_label`, et les 8 macronutriments).
       - `Coller & Remplir JSON` : lit le presse-papiers (ou ouvre une modale de collage manuel si le navigateur refuse l'accès), supprime d'éventuelles balises markdown ```` ```json ````, normalise `'liquid'` → `'drink'` silencieusement, valide les types/nombres `>= 0` (`default_quantity > 0` si non `null`, rétrocompatible avec les anciens JSON 12/13 clés sans `sugar_source`/`default_quantity`/`default_label`), pré-remplit la quantité courante si `default_quantity` est renseignée et remplit automatiquement le formulaire.
   - **`Historique`** (copie rapide d'entrées passées du **profil actif uniquement**) :
     - Sous-mode **`Aliments passés`** : appel à la RPC dédupliquée `search_past_meal_items` (50 aliments distincts les plus récents) avec 2 actions :
       - **`+ Ajouter`** : copie en 1 tap dans le repas courant.
       - **`Copier en libre`** : bascule sur `Manuel` et pré-remplit nom, type, quantité, unité, exactitude et les **8 macronutriments normalisés** (`/100g` ou `/100ml` pour `g`/`ml`, `/1 unité` sinon, avec garde-fou anti-division par zéro si `quantity <= 0`).
     - Sous-mode **`Repas complets`** : charge tout un repas passé dans le compositeur courant pour ajustement avant enregistrement.
5. **Bas du formulaire** :
   - Toggle `Afficher l'estimation totale du repas`.
   - Carte **`Synthèse du Repas`** (4 macros principales + 4 secondaires).
   - Champs optionnels `Titre du repas` (auto-généré si vide) et `Note / Commentaire`.
   - Bouton principal vert **`Enregistrer le Repas`**.
   - Bouton secondaire **`Enregistrer aussi comme recette`** (ouvre l'éditeur de recette pré-rempli avec la composition actuelle).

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
1. **En-tête** : titre `Catalogue d'Aliments`, badge compteur (`X aliments · Partagé famille`) et bouton vert **`+ Nouvel aliment`**.
2. **Recherche, filtres et tri** (fonction pure `filterAndSortFoods`) :
   - Recherche instantanée par nom.
   - Pills catégories : `Tous`, `Protéiné`, `Plaisir Solide`, `Plaisir Boisson`, `Repas`.
   - Filtre secondaire compact par type : `Tous` / `Solide` / `Boisson`.
   - Tri : `A → Z`, `Plus récents`, `Kcal ↑`, `Kcal ↓`, `Protéines ↓`.
3. **Affichage & État vide** :
   - Catalogue vide : boutons **`+ Créer un premier aliment`** et **`Coller un JSON`** (parse directement le presse-papiers et pré-remplit la modale).
   - Cartes aliment : nom, badge optionnel de **portion par défaut** entre crochets (`[250ml]`, `[250ml · 1 canette]`, `[30g]`, via `formatFoodDefaultBadge`), badge/icône `Solide` ou `Boisson`, badges catégories, base de référence (`/ 100g`, `/ 100ml` ou `/ unité`), et 4 macros principales. **Au tap sur une carte**, les 4 macros secondaires (`dont Sucres`, `dont Saturés`, `Fibres`, `Sel`) se déplient/replient.
4. **Actions sur chaque carte** (modale réutilisable `FoodFormModal.tsx`) :
   - **Portion par défaut optionnelle** : champs `Quantité par défaut` (`inputMode="decimal"`, strictement `> 0` si renseigné, suffixe dynamique `ml`/`g`/`unité`) et `Mini-label portion` (max 40 caractères, ex. `1 canette`, désactivé si quantité vide) avec aperçu en direct `Affichage catalogue : [...]` et auto-remplissage JSON (15 clés).
   - **`Ajouter au repas`** : bascule vers `Repas` avec l'aliment présélectionné en mode `Catalogue` (quantité pré-remplie via `getDefaultQuantityForFood`).
   - **`Modifier`** : édite la fiche dans `foods`. **Par défaut, aucune donnée historique ni recette n'est modifiée.** Si des éléments liés existent pour ce `food_id`, 2 cases à cocher optionnelles **décochées par défaut** s'affichent :
     1. `Mettre à jour aussi mes entrées passées liées (X)` — recalcule uniquement les `meal_items` du **profil actif** (jamais ceux de l'autre profil).
     2. `Mettre à jour aussi les recettes partagées liées (Y)` — recalcule les `recipe_items` liés.
     - Recalcul sécurisé au prorata (`per_100` ↔ `g`/`ml`, `per_unit` ↔ `unité`) : ne modifie **jamais** `name` ni `quantity` des lignes historiques ; toute ligne d'unité incompatible est **ignorée** et comptabilisée dans le toast récapitulatif (`X recalculées · Y ignorées (unité incompatible)`).
   - **`Dupliquer`** : ouvre la modale de création pré-remplie (`Nom (copie)`, y compris `default_quantity` et `default_label`).
   - **`Supprimer`** : suppression avec confirmation (`ConfirmDialog`) ; les repas et recettes existants conservent leurs données (`food_id` passe à `NULL`).

### D. Onglet `Recettes` (`src/components/nutrition/RecipesTab.tsx`)
Création et réutilisation de recettes composées partagées entre les 2 profils :
1. **Liste des recettes** : recherche, filtres catégories, badge `✓ Sûr` (si tous les ingrédients sont exacts) ou `Estimation (X/N estimés)` (si au moins 1 ingrédient est estimé), nombre d'ingrédients, nombre de portions, macros **par portion**, **totales** et **`/100g ou 100ml`** (si poids total défini).
2. **Actions** : `Ajouter à un repas` (présélectionne la recette dans `Repas`), `Modifier`, `Dupliquer`, `Supprimer` (avec confirmation).
3. **Créateur / Éditeur de Recette** :
   - Nom, catégories, note optionnelle, toggle `Solide` / `Liquide`.
   - **Portionnement avec garde-fous** : nombre de portions (décimales acceptées, strictement `> 0`) et poids total cuit/final optionnel (strictement `> 0` si renseigné, empêchant tout `NaN` / `Infinity`) avec bouton rapide **`Utiliser la somme`** des ingrédients en `g`/`ml`.
   - **3 sources d'ingrédients combinables dans la même recette** : `Catalogue` (aliment partagé), `Historique` (entrée passée dédupliquée avec `+ Ajouter` et **`Copier en libre`**, ou import en 1 clic de tous les ingrédients d'un repas complet), `Manuel / Est.` (avec outils IA JSON).
   - Chaque ingrédient conserve son badge d'origine (`Catalogue`, `Historique`, `Manuel`) et son badge `✓ Sûr` / `Estimation`, avec quantité ajustable, **bouton crayon `Éditer macros`** (modale `EditItemMacrosModal`, pour cette recette uniquement) et suppression.
   - **Synthèse en direct (3 vues)** : `Par portion` · `Total recette` · `Pour 100g / 100ml` (si poids renseigné).
   - **Immutabilité de l'historique** : modifier ou supprimer une recette ne modifie jamais les repas déjà enregistrés dans `meal_items`.

### E. Onglet `Historique` (`src/components/nutrition/MealHistoryTab.tsx`)
- Repas du profil actif groupés par `local_date` (en-têtes en français long, ex. `vendredi 18 décembre 2026`) avec total calorique de la journée.
- Chaque carte affiche : heure en vert, titre, badge `✓ Sûr` ou `Estimation`, résumé macros et section `ALIMENTS DU REPAS (N)`.
- **Actions par repas** :
  - **Copier** (menu rapide à 3 options) : *Copier à aujourd'hui (maintenant)*, *Copier vers une date/heure au choix*, *Charger dans « Repas » pour ajuster*.
  - **Enregistrer en recette** : ouvre l'éditeur de recette pré-rempli avec les aliments du repas.
  - **Modifier (crayon)** : ouvre la modale plein écran **`Modifier le Repas`** (`EditMealModal.tsx`) — édition date/heure/titre/exactitude, synthèse recalculée en temps réel, modification quantité/unité/`Sûr`/`Approx.`, **bouton crayon `Éditer macros`** (`EditItemMacrosModal`) ou suppression d'aliments, bloc cyan d'ajout d'aliment supplémentaire (`Catalogue` / `Entrée Libre` / `Historique` avec `+ Ajouter` et **`Copier en libre`**), et bouton rouge de suppression du repas entier.
  - **Supprimer (corbeille)** : suppression avec confirmation.
- **Action rapide par aliment individuel** : icône `Copier` ouvrant 4 choix — *Ajouter au repas en cours*, ***Copier en libre (Manuel)***, *Ajouter au catalogue partagé* (normalisé `/100g` ou `/unité`), ou *Envoyer dans une nouvelle recette*.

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

Sous-application PWA autonome et totalement isolée (aucun lien vers `/` ni `/nutrition`), protégée par `NEXT_PUBLIC_FAMILY_PIN` si défini. Aucune API TMDB intégrée pour le moment : les affiches utilisent `poster_url` en `<img>` (`loading="lazy"` + fallback `onError`), et la colonne `tmdb_id` reste nullable pour une évolution future.

### Multi-comptes famille (4 membres)
- Section **« Compte actif »** en haut de l'onglet **`Réglages`** (`DvdSettingsTab.tsx`) permettant de basculer sans mot de passe entre **4 profils génériques éditables** (`Membre 1` à `Membre 4`), choix mémorisé en `localStorage` (`dvd_active_member_id`).
- **Redirection automatique** vers **`Collection`** après chaque changement de membre afin d'afficher immédiatement ses filtres et son bandeau de rappel de notation.
- **Rappel discret cliquable** du membre actif dans l'en-tête mobile et la barre latérale desktop (pastille couleur + prénom ouvrant directement **`Réglages`**).

### Responsive Mobile PWA & Desktop
- **Mobile (`< md`)** : en-tête compact avec tiroir **`< Menu`**, barre basse flottante glassmorphism (`DvdBottomNav.tsx`, safe-area iOS `pb-[calc(env(safe-area-inset-bottom)+1rem)]`), grilles d'affiches `grid-cols-2`, bouton flottant `+`, modales adaptées plein écran.
- **Tablette & Ordinateur (`>= md / lg`)** : barre basse flottante masquée (`md:hidden`) au profit d'une **barre latérale gauche compacte** (`DvdSidebar.tsx` : bouton `+ Ajouter`, 4 onglets avec badges sorties / pool famille, sélecteur des 4 membres, statut stockage). Grilles d'affiches `sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6`. Page de détail dédiée **`/dvd/[id]`** (`DvdDetailPageClient.tsx`) en **2 colonnes** dès `md` (`280px` affiche + bouton tirage `sticky` à gauche ; métadonnées, localisation et visionnages/épisodes fluides à droite).
- **PWA standalone** : manifest `/dvd/manifest.webmanifest` avec `display: 'standalone'`, `orientation: 'any'`, `theme_color: '#09090b'` (compatible téléphone, tablette et ordinateur).

- **Menu hamburger (`DvdMenuDrawer.tsx`)** : accessible en haut à gauche sur mobile **et** desktop (`DvdSidebar.tsx`), permet de basculer entre **`DVDthèque`** (changement de membre **totalement libre, sans aucun code PIN**) et **`Wishlist`** (protégée par un **PIN 4 chiffres propre à chaque membre**).
- **Navigation (barre basse mobile / sidebar desktop à 5 onglets)** :
`Collection` · `Étagères` · `Hasard` *(libellé desktop `Au hasard`)* · `Listes` · `Réglages`

1. **`Collection`** (`src/components/dvd/DvdCollectionTab.tsx`) :
   - Recherche instantanée (`title_fr`, `title_original`, `director`, `cast_members`, `genres`, `note`, `source_note`, `barcode`).
   - Bouton prioritaire **« Manquants / Prêtés »** avec compteur badge (filtre les œuvres/saisons `physical` avec `presence_status IN ('loaned', 'missing')`).
   - Filtres rapides : `Tous` / `Films` / `Séries`, `Physique` / `Streaming`, `Non vu par [membre]`, **`Coups de cœur (≥ 4★)`**, et panneau `Filtres` (`Genre`, `Langue`, `Format`, `Pièce`, `Étagère`).
   - Tri : **`Titre A → Z`**, **`Mieux notés ↓`** (moyenne famille décroissante, non notés en dernier) et **`Année ↓`**.
   - Bandeau de filtre actif + bouton **`Réinitialiser`** (notamment après clic sur un acteur, réalisateur ou genre depuis une fiche).
   - Toggle compact **`Grille | Détaillé`** (`LayoutGrid` / `List`) à gauche du tri, mémorisé en `localStorage` (`dvd_collection_view_mode`, défaut `'grid'`).
   - Mode **`Grille`** : affiches responsive (`grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6`) avec badges type (`Série`), format, statut (`Prêté` / `Manquant` / `Streaming`), note moyenne famille (`★ 4,3`), bouton rapide **pool de tirage** (`Dices`) et mini indicateur vu / progression (`X/Y`).
   - Mode **`Détaillé`** : cartes horizontales mobile & desktop avec miniature, titre FR, année, format, mini-badge `Streaming`/`Prêté`/`Manquant`, résumé (`synopsis` `line-clamp-2` mobile / `md:line-clamp-3` desktop), durée (ou saisons/ép.), genres, **réalisateur / créateur et 3–4 premiers acteurs cliquables** (ordre exact de `cast_members`, filtrage direct sans ouvrir la fiche), sans emplacement ni note moyenne, avec bouton rapide de tirage.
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
   - Bloc **Localisation & Présence** (édition rapide inline pour les `physical` ; badge « Vu hors collection physique » + `source_note` pour les `streaming_only`).
   - **Note moyenne famille** (`★ 4,3`) affichée en haut de la fiche (mobile et desktop) si au moins une note existe.
   - **Visionnage & historique complet (`DvdInlineWatchLogger.tsx`, `DvdEditWatchModal.tsx`, `DvdStarRating.tsx`)** : enregistrer un nouveau visionnage crée **toujours** une nouvelle ligne dans `dvd_watches` (aucun écrasement). La modale `DvdLogWatchModal.tsx` reste utilisée depuis `Au hasard` (`/dvd`).
     - **Barre d'action principale (Films)** : bouton accentué `#f59e0b` **`Vu` / `Vu ✓`** + petit bouton icône-only **neutre** (`CalendarPlus`, **sans** `#f59e0b`) *« Ajouter un ancien visionnage »*. Si le membre actif n'a pas encore de visionnage daté d'aujourd'hui, `Vu` déplie/replie l'enregistreur inline (date fixée à aujourd'hui). Si le membre actif a déjà un visionnage d'aujourd'hui, **`Vu ✓`** supprime toute la séance du jour (`deleteDvdWatches`, tous membres confondus), avec `ConfirmDialog` dès qu'une note/commentaire est présent ou que plusieurs membres sont concernés.
     - **Enregistreur inline extensible (`DvdInlineWatchLogger.tsx`)** : pleine largeur sans modale (mobile & desktop), sélection multi-membres (« Vu avec »), date masquée si ouvert via `Vu` ou sélecteur `<input type="date">` `16px` + toggle **« Date inconnue »** si ouvert via le bouton neutre d'ancien visionnage. Note (1–5★) et commentaire (`16px`) appliqués **uniquement** au membre actif (`logged_by_member_id = activeMemberId` ; les autres membres cochés restent à `rating = null`, `comment = null`, `review_prompt_dismissed = false` pour déclencher `DvdReviewPromptBanner`). Case cochée par défaut *« Retirer du tirage au sort »* si l'œuvre est dans `dvd_random_pool`.
   - **Séries** : progression par saison (`X / Y ép.`), `Tout marquer vu`, **`Noter la saison`** (`season_id`, `episode_number = null`) et bouton icône neutre d'ancien visionnage utilisant le **même enregistreur inline `DvdInlineWatchLogger.tsx`**, grille d'épisodes avec tap rapide `Vu aujourd'hui` / `Retirer vu` + note/commentaire inline ou modale par épisode, et surcharge optionnelle de lieu/prêt propre à chaque saison.
   - **Historique (films, saisons, épisodes)** : tri chronologique décroissant avec les **dates inconnues tout en bas**, pastille/nom membre, date ou *« Date inconnue »*, badge **`Re-visionnage`** à partir de la 2ᵉ entrée chronologique d'un même membre, étoiles `#f59e0b`, commentaire. Sur chaque ligne : **`Modifier`** (`Pencil`, ouvre `DvdEditWatchModal.tsx` plein écran mobile / centrée desktop avec anti-perte `useUnsavedChanges` — fermeture/annulation sans quitter `/dvd/[id]`) et **`Supprimer`** (`Trash2`, **toujours** confirmé par `ConfirmDialog`).
   - **Bandeau de rappel de notation (`DvdReviewPromptBanner.tsx`)** : affiché discrètement en haut de `/dvd` quand un autre membre t'a coché sans note ni commentaire (`logged_by_member_id !== activeMemberId` et `review_prompt_dismissed === false`), avec lien direct vers `/dvd/[id]` et actions **`Noter / Commenter`** (formulaire inline) et **`Ignorer`**.
   - **Modale de modification locale (`DvdEditModal.tsx`)** : ouverte au clic sur **`Modifier`** depuis `/dvd/[id]`, réutilise `DvdItemFormFields.tsx` (1 colonne mobile / 2 colonnes `md+`, plein écran sur mobile, centrée `max-h-[90vh]` avec header/footer `sticky` sur desktop). Conserve `unsavedChanges.ts` / `useUnsavedChanges.ts` (`Enregistrer` désactivé si `!isDirty`, interception `×`, `Annuler`, `Échap` et backdrop via `ConfirmDialog`). Annuler, fermer ou abandonner ferme uniquement la modale et **laisse l'utilisateur sur `/dvd/[id]`** sans redirection ; enregistrer sauvegarde puis recharge les données de la fiche sur `/dvd/[id]`.
3. **Ajout manuel & Import JSON Gemini (`DvdAddModal.tsx` & `DvdItemFormFields.tsx`)** :
   - **Formulaire réutilisable `DvdItemFormFields.tsx`** (1 colonne mobile, **2 colonnes sur `md+`**, champs en `16px`, aucune section « Déjà vu ») partagé entre l'onglet Manuel de `DvdAddModal`, la modale d'édition `DvdEditModal` (sur `/dvd/[id]`) et la sous-modale d'édition d'un élément du lot. Inclut `URL de l'affiche (poster_url)` avec aperçu en direct (`<img>` + fallback `onError`), autocomplétion tags, **réordonnancement manuel `←` / `→` des acteurs (`cast_members`)** respectant l'ordre tête d'affiche (exigé également par `DVD_GEMINI_PROMPT`), saisons si Série, avertissement ambre non bloquant **`Déjà dans la collection`** si doublon (`title_fr` + `year` insensible à la casse).
   - **Protection anti-perte (« dirty check », `unsavedChanges.ts` + `useUnsavedChanges.ts`)** : active sur la modale **Modifier**, **Ajouter manuel / JSON unique**, la **vue Lot** et la **sous-modale d'édition d'un élément de lot**. Compare un snapshot initial normalisé (espaces, ordre/casse des tableaux, saisons si série) pour désactiver **`Enregistrer`** tant que `isDirty === false` en édition et intercepter `×`, **`Annuler`** (pied de modale sticky), `Échap` (`Escape`) et clic backdrop via `ConfirmDialog` (*« Abandonner les modifications ? »* — *« Continuer l'édition »* / *« Abandonner »*).
   - **JSON Gemini — 1 seul élément (`items.length === 1`)** : **jamais** ajouté automatiquement ; bascule automatiquement sur l'onglet **Manuel** pré-rempli avec bandeau discret *« Pré-rempli depuis le JSON — vérifie les infos avant d'enregistrer »* + bouton **`Annuler l'import`**. Enregistrement uniquement au clic sur **`Ajouter à la collection`**.
   - **JSON Gemini — lot (`items.length >= 2`)** : reste sur la vue **Lot** (`src/lib/dvd/batchImport.ts`) avec cases à cocher (**décochées automatiquement** + badge ambre *« Déjà dans la collection »* sur les doublons probables), réglages communs (`Physique` / `Streaming` + `source_note`, `Étagère` et `Étage` optionnel avec `1 = bas`), **protection `hasCustomLocation`** (changer le sélecteur global n'écrase jamais un élément personnalisé), bouton crayon **`Modifier`** ouvrant une **sous-modale dédiée** d'édition individuelle locale au lot, et bouton **`Importer la sélection (N)`**.
   - **Robustesse Supabase (`getDvdSnapshot`)** : les erreurs PostgREST/Supabase sont toujours formatées en `Error` lisibles (`formatSupabaseError`, jamais `{}`). Si seule la table optionnelle `dvd_random_pool` est absente sur un projet Supabase existant, `/dvd` reste utilisable avec un bandeau d'avertissement ambre pointant vers `20261226_add_dvd_random_pool.sql`.
4. **`Étagères`** (`src/components/dvd/DvdShelvesTab.tsx`) :
   - Section prioritaire **« Sortis / Prêtés / Manquants »** en haut (films & saisons, chez qui, depuis quand et emplacement complet `Pièce · Étagère · Étage N`).
   - Hiérarchie **`Pièce → Étagère → Étage`** (préparant une future vue 3D par pièce) : les **Pièces** (`dvd_rooms`) apparaissent en sections principales (plus *« Sans pièce »* si besoin), puis leurs étagères classées de **`Étage N`** (haut) jusqu'à **`Étage 1`** (bas), avec compteur et titres cliquables (plus section physiques sans étagère).
5. **`Au hasard`** (`src/components/dvd/DvdRandomTab.tsx`) :
   - Mode **Sélection famille** (pool collaboratif persisté via `dvd_random_pool`) : chacun peut ajouter/retirer 1 ou plusieurs œuvres depuis `Collection`, la fiche `/dvd/[id]` ou la recherche rapide. Affiche les **compteurs par membre**, les **pastilles couleur/prénom** de qui a proposé chaque œuvre, un toggle **`Tirage équitable`** (1 chance par œuvre unique) vs **`Bonus doublon`** (poids proportionnel au nombre de membres), **`Tirer au sort parmi la sélection`**, **`Vider ma sélection`** et **`Tout vider`** (avec confirmation).
   - Mode **Par critères** (`Film` / `Série` / `Peu importe`, genres, langues, format, durée max, inclure/exclure `Streaming`, multi-sélection `Non vu par`, compteur en direct, bouton `Tirer au sort`).
   - Carte résultat avec affiche, infos clés, pastilles des membres (mode `Sélection famille`), localisation/statut (`Pièce · Étagère · Étage N`), `Relancer`, `Ouvrir la fiche`, bouton rapide **`Vu`** et **`Noter / séance`**.
6. **`Listes`** (`src/components/dvd/DvdListsTab.tsx`) : deux systèmes **strictement séparés** (aucun mélange d'affichage, de tables, de requêtes ni de sélecteurs), pilotés en haut par un sélecteur segmenté **`Temporaires`** (`Clock`) | **`Permanentes`** (`Bookmark`) :
   - **Listes temporaires** (`dvd_temp_lists`, `dvd_temp_list_members`, `dvd_temp_list_items`) : visibles par tous les membres. Création (`+ Nouvelle liste temporaire`) avec nom (`16px`), **tous les membres cochés par défaut** et option `Masquer qui a ajouté les films` (`hide_authors`, décoché par défaut). **Paramètres (`Settings`)** modifiables **uniquement par le créateur (`owner_member_id`)** (renommer, `hide_authors`, membres). **Suppression (`Trash2`)** accessible à tous avec `ConfirmDialog`, nettoyant les 3 tables `dvd_temp_list*` sans toucher à `dvd_items` ni `dvd_perm_lists*`. Regroupement automatique des doublons d'un même `item_id` en **une seule carte** (`Ajouté par Marie, Paul` si `!hide_authors`, purement visuel et réversible). Toggle **`Simple` | `Détaillé`** mémorisé sous `dvd_temp_lists_view_mode`, bouton `Dices` (`dvd_random_pool`) et clic vers `/dvd/[id]`.
   - **Listes permanentes** (`dvd_perm_lists`, `dvd_perm_list_items`) : collections durables indépendantes (sans membres invités ni `hide_authors`), création (`+ Nouvelle liste permanente`), renommage, suppression avec `ConfirmDialog`, recherche rapide inline (`16px`), toggle **`Simple` | `Détaillé`** mémorisé sous la clé distincte `dvd_perm_lists_view_mode`, bouton `Dices` et clic vers `/dvd/[id]`.
7. **`Réglages`** (`src/components/dvd/DvdSettingsTab.tsx`) :
   - Édition des **4 membres** (nom, couleur, **PIN Wishlist 4 chiffres** optionnel : définir / modifier / retirer, `type="password"`, `inputMode="numeric"`, `16px`).
   - Gestion des **Pièces** (`dvd_rooms`) : créer, renommer, réordonner, supprimer (avec confirmation, passe les étagères dans *« Sans pièce »*).
   - Gestion des **étagères** (`dvd_locations`) regroupées par pièce : ajout, renommage, association/changement de pièce (*« Aucune pièce »* + `dvd_rooms`), `shelf_count` (`>= 1`, bornage automatique des étages existants si réduit), réordonnancement et suppression (avec confirmation).
   - **Export / Import JSON** complet des 13 tables `dvd_*` (incluant `dvd_rooms`, `dvd_random_pool`, les 5 tables `dvd_temp_list*` / `dvd_perm_list*` et `dvd_wishlist`, compatible Supabase & `localStorage`, rétrocompatible si absentes, avec confirmation avant écrasement).

8. **`Wishlist` familiale commune** (`src/components/dvd/DvdWishlistPinGate.tsx` & `src/components/dvd/DvdWishlistView.tsx`) :
   - **Protection PIN uniquement sur la Wishlist** : si le membre actif a défini un `wishlist_pin` à 4 chiffres et n'est pas encore déverrouillé dans `sessionStorage` (`dvd_wishlist_unlocked_${memberId}`), un écran PIN est affiché (avec erreur claire et bouton `Retour à la DVDthèque`). Sinon, la Wishlist s'ouvre directement avec un bandeau discret *« Définis un PIN à 4 chiffres dans Réglages pour protéger tes surprises »*. Changer de membre actif dans la `DVDthèque` ne demande **jamais** de PIN mais re-verrouille automatiquement la Wishlist.
   - **Règle secrète « Acheté · Chut »** (`getWishlistItemVisibility`) :
     - Pour les **autres membres** (`activeMemberId !== item.added_by_member_id`) : bouton **`Déjà acheté` / `Acheté ✓`** ; si acheté, carte grisée (`opacity-50 grayscale`) avec badge **`Acheté · Chut`** et pastille/prénom de `purchased_by_member_id`.
     - Pour **celui qui a ajouté l'article** (`activeMemberId === item.added_by_member_id`) : **aucun** grisé, **aucun** badge, **aucun** acheteur et **aucun** bouton `Déjà acheté`.
   - **Ajout / Modification avec JSON Gemini identique à `DvdAddModal`** : `Copier prompt` (`DVD_GEMINI_PROMPT`) + `Coller JSON` (`parseDvdGeminiJson`, nettoyage markdown, 1 élément pré-remplit `Manuel`, ≥ 2 éléments ouvrent une liste cochable avec format et priorité communs). Champs complets (`16px`) : **Priorité** (`Normale` / `Prioritaire` ambre `#f59e0b`), **Format souhaité** (`DVD` / `Blu-ray` / `4K` / `Peu importe`), **Note courte**, titre FR/VO, `Film`/`Série`, année, durée, réalisateur/créateur, casting réordonnable `← →`, genres, langues, URL affiche avec aperçu + fallback `onError`, synopsis, et avertissement ambre non bloquant *« Déjà dans la collection »*.
   - **Recherche, Tri, Filtres & Actions** : recherche instantanée (`title_fr`, `title_original`, `director`, `cast_members`, `genres`, `note`), tri **`Plus récents`** (défaut) / **`Plus anciens`** / **`Titre A → Z`** / **`Année de sortie ↓`** (années manquantes en bas), filtre `Tous` / `Demandé par [membre]`, toggle **`Images` | `Liste détaillée`** (`dvd_wishlist_view_mode`) avec indicateur de priorité (`★`) et note courte. **`Supprimer`** ouvert à tous avec `ConfirmDialog`. **`Transférer`** toujours visible pour tout le monde (sans avertissement anti-spoiler) : ouvre `DvdAddModal` pré-rempli avec toutes les métadonnées et retire l'article de `dvd_wishlist` uniquement après enregistrement réussi dans `dvd_items`.

### Base de données Supabase (`20261226_create_dvd_tables.sql`, `20261226_add_dvd_random_pool.sql`, `20261226_add_dvd_rooms.sql`, `20261226_add_dvd_watch_reviews.sql`, `20261227_add_dvd_lists.sql`, `20261227_add_dvd_wishlist.sql`, `20261227_extend_dvd_wishlist.sql`) & fallback `localStorage`
- **13 tables préfixées `dvd_*`** (RLS permissive V1 + `GRANT SELECT, INSERT, UPDATE, DELETE` aux rôles `anon, authenticated`) :
  - `public.dvd_members` (`id`, `name`, `color`, `wishlist_pin` 4 chiffres nullable, `created_at`) — seed automatique de `Membre 1` à `Membre 4` si vide.
  - `public.dvd_rooms` (`id`, `name`, `sort_order`, `created_at`).
  - `public.dvd_locations` (`id`, `room_id` nullable FK → `dvd_rooms(id) ON DELETE SET NULL`, `name`, `shelf_count >= 1`, `sort_order`, `created_at`).
  - `public.dvd_items` (`id`, `media_type`, `ownership_type`, `source_note`, `title_fr`, `title_original`, `year`, `director`, `cast_members[]`, `genres[]`, `duration_min`, `format`, `languages[]`, `synopsis`, `poster_url`, `tmdb_id`, `barcode`, `location_id`, `shelf_level`, `shelf_order`, `presence_status`, `loaned_to`, `loaned_at`, `is_exact`, `note`, `created_at`, `updated_at`).
  - `public.dvd_seasons` (`id`, `item_id` CASCADE, `season_number`, `episode_count`, `year`, `poster_url`, surcharges optionnelles `location_id`, `shelf_level`, `presence_status`, `loaned_to`, `loaned_at`, `UNIQUE (item_id, season_number)`).
  - `public.dvd_watches` (`id`, `item_id` CASCADE, `season_id` CASCADE nullable, `episode_number` nullable, `member_id` CASCADE, `watched_date` nullable, `rating` 1..5 nullable, `comment`, `logged_by_member_id` nullable FK → `dvd_members(id) ON DELETE SET NULL`, `review_prompt_dismissed` DEFAULT `false`, `created_at`).
  - `public.dvd_random_pool` (`id`, `item_id` CASCADE, `member_id` CASCADE, `created_at`, `UNIQUE (item_id, member_id)`).
  - **Listes temporaires** : `public.dvd_temp_lists` (`id`, `name`, `owner_member_id`, `hide_authors`, `created_at`), `public.dvd_temp_list_members` (`PK (list_id, member_id)`), `public.dvd_temp_list_items` (`id`, `list_id`, `item_id`, `added_by_member_id`, `created_at`, `UNIQUE (list_id, item_id, added_by_member_id)`).
  - **Listes permanentes** : `public.dvd_perm_lists` (`id`, `name`, `owner_member_id`, `created_at`), `public.dvd_perm_list_items` (`id`, `list_id`, `item_id`, `added_by_member_id`, `created_at`, `UNIQUE (list_id, item_id)`).
  - **Wishlist** : `public.dvd_wishlist` (`id`, `title_fr`, `title_original`, `media_type`, `year`, `director`, `cast_members[]`, `genres[]`, `duration_min`, `languages[]`, `poster_url`, `synopsis`, `format_wanted`, `priority` `'normal'|'high'`, `added_by_member_id`, `is_purchased`, `purchased_by_member_id`, `purchased_at`, `note`, `created_at`).
- **Index** : `idx_dvd_locations_room_id`, `idx_dvd_items_media_presence`, `idx_dvd_seasons_item_id`, `idx_dvd_watches_item_member`, `idx_dvd_watches_member_review`, `idx_dvd_random_pool_item_member`, `idx_dvd_temp_list_members_list_id`, `idx_dvd_temp_list_items_list_id`, `idx_dvd_perm_list_items_list_id`, `idx_dvd_wishlist_created_at`.
- **Fallback `localStorage`** (`src/lib/dvd/dataStore.ts`, clé dédiée **`dvd_local_db_v1`**) : parité complète sans configuration Supabase (protégé SSR via `hasBrowserStorage()`).

---

## 8. Sous-application 3 : Sauvegardes Portail (`/backup`, accent `#38bdf8`)

Sous-application PWA autonome et totalement isolée (**aucun lien, bouton ni redirection vers `/`, `/nutrition` ou `/dvd`**), protégée par `NEXT_PUBLIC_FAMILY_PIN` si défini (via `src/app/layout.tsx`), responsive mobile PWA (`font-size: 16px`, safe-area iOS) et desktop (`max-w-4xl` centré). Compatible **Supabase** et **fallback `localStorage`** (`suivi_local_db_v1` et `dvd_local_db_v1`).

### Architecture & Transfert paginé (`src/lib/supabaseTransfer.ts` & `src/lib/backup.ts`)
- **`fetchAllRows(table, orderColumns)`** : lit toutes les lignes par blocs de **1 000** via `.range(from, to)` avec tri déterministe (`id`, ou `['profile_id', 'local_date']` pour `quest_day_settings`) jusqu'à un bloc incomplet — empêche toute troncature silencieuse sur `meal_items`, `meals`, `dvd_watches`, etc. Également utilisé par `exportAllData` (`/nutrition`) et `exportDvdData` (`/dvd`, en ignorant proprement `dvd_rooms` et `dvd_random_pool` avec avertissement console si absentes).
- **`insertInChunks(table, rows, chunkSize = 300)`** et **`upsertInChunks(table, rows, onConflict, chunkSize = 300)`** : envoi par lots de **300 lignes** pour éviter les timeouts / payloads trop volumineux lors de restaurations importantes, avec déduplication intra-lot sur la clé de conflit pour `upsertInChunks`.

### Format JSON unifié / séparé & rétrocompatibilité
- **Export unifié** (`portail-famille-backup-YYYY-MM-DD.json`) : enveloppe `backup_version: 1`, `app: 'portail-famille'`, `exported_at`, `storage_mode`, `meta.counts` (`nutrition` et/ou `dvd`), et sections `nutrition` (8 tables) / `dvd` (13 tables, dont les 5 tables `dvd_temp_list*` / `dvd_perm_list*` et `dvd_wishlist` optionnelles pour la rétrocompatibilité).
- **Exports séparés** :
  - Nutrition seule → `nutrition-backup-YYYY-MM-DD.json` (`nutrition` + `meta.counts.nutrition`).
  - DVDthèque seule → `dvd-backup-YYYY-MM-DD.json` (`dvd` + `meta.counts.dvd`).
- **Détection automatique à l'import (`parseBackupFile`)** : reconnaît les exports unifiés `portail-famille`, séparés `nutrition` / `dvd`, et les **anciens exports individuels** générés depuis `Quête → Réglages` (`/nutrition`) ou `Réglages` (`/dvd`). Rejette proprement tout fichier invalide avec un message d'erreur explicite.

### Restauration sécurisée (`Fusion (upsert)` vs `Remplacement complet`)
- **Validation préalable obligatoire en mémoire** avant toute écriture ou suppression : structure, types, nombres finis et **intégrité des clés étrangères** des sections cochées.
- **Mode `Fusion (upsert)`** : aucune suppression ; ajout/mise à jour par lots (`upsertInChunks`) dans l'ordre parents → enfants avec les clés de conflit adaptées :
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
1. **En-tête** : titre *« Sauvegardes Portail »*, badge du mode actif (`Supabase connecté` / `Mode local`), et date de la dernière sauvegarde réussie (`portal_last_backup_at` en `localStorage`) avec badge couleur (vert `< 7 j`, ambre `>= 7 j`, gris si jamais fait).
2. **Section 1 — État actuel des données** : 2 cartes côte à côte sur desktop (`grid-cols-1 md:grid-cols-2`) affichant le nombre exact de lignes (`count: 'exact', head: true` sur Supabase) pour les 8 tables Nutrition et les 13 tables DVDthèque + bouton **`Actualiser les compteurs`**.
3. **Section 2 — Exporter en JSON** : cases à cocher cochées par défaut (`Suivi Nutrition & Quête (8 tables)` et `DVDthèque Famille (13 tables)`), bouton principal dynamique **`Télécharger la sauvegarde (.json)`**, boutons rapides **`Nutrition seule`** / **`DVDthèque seule`** et option **`Copier le JSON`**.
4. **Section 3 — Restaurer depuis un fichier JSON** : sélecteur `<input type="file" accept=".json,application/json">` avec glisser-déposer desktop / sélecteur natif mobile, aperçu avant action (format détecté, date d'export, compteurs par table comparés à `meta.counts` avec alerte en cas d'écart, cases à cocher des sections), segmented control **`Fusion (upsert)`** vs **`Remplacement complet`**, confirmation obligatoire via `ConfirmDialog` (avertissement rouge explicite en mode remplacement, ton cyan `#38bdf8` en mode fusion), barre de progression en direct, résumé final et rechargement automatique des compteurs.

---

## 9. Configuration, Scripts & Déploiement

### Variables d'environnement (`.env.local` / Vercel)
Voir `.env.local.example` :
```env
NEXT_PUBLIC_SUPABASE_URL=https://votre-projet.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_...   # Clé publique Publishable ou anon legacy (JAMAIS sb_secret_...)
NEXT_PUBLIC_FAMILY_PIN=                            # Optionnel : code PIN 4 chiffres
```

### Commandes utiles
| Commande | Description |
| :--- | :--- |
| `npm run dev` | Démarre le serveur de développement Next.js |
| `npm test` | Exécute les tests unitaires métier, PWA, DVDthèque & Sauvegardes (`src/lib/__tests__/domain.test.ts`, `pwa.test.ts`, `dvd.test.ts`, `backup.test.ts`) |
| `npm run typecheck` | Vérification TypeScript stricte (`tsc --noEmit`) |
| `npm run build` | Compile le build de production optimisé pour Vercel |
| `npm run start` | Lance le serveur de production après `npm run build` |

### Déploiement Supabase + Vercel
1. Créer un projet Supabase et exécuter l'intégralité de `supabase/schema.sql` dans le **SQL Editor** (sur une base déjà existante, exécuter `supabase/migrations/20261222_add_sugar_source_macro_targets_and_trends.sql` puis `supabase/migrations/20261223_add_food_default_quantity.sql`). Pour activer **DVDthèque Famille (`/dvd`)**, exécuter également `supabase/migrations/20261226_create_dvd_tables.sql` (ou, si la base DVD existe déjà sans la table du pool collaboratif, exécuter `supabase/migrations/20261226_add_dvd_random_pool.sql`).
2. Importer le dépôt sur Vercel et configurer `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (**clé publique uniquement**) et optionnellement `NEXT_PUBLIC_FAMILY_PIN`.
3. Déployer : sur iOS/Android, ouvrir `/` pour choisir une application (ou ouvrir directement `/nutrition`), puis choisir *Sur l'écran d'accueil* pour installer chaque sous-app en PWA autonome.
