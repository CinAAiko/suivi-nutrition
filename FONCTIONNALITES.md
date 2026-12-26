# Portail Famille & Suivi Nutrition & Quête — Documentation complète des fonctionnalités

Portail personnel et familial **multi-applications PWA mobile-first** en mode sombre :
- **`/`** : lanceur d'applications (`src/app/page.tsx`, piloté par `src/lib/apps.ts`).
- **`/nutrition`** : sous-application autonome et isolée **Suivi Nutrition & Quête** (suivi des **macronutriments**, **catalogue d'aliments** et **recettes partagées** entre 2 profils famille, module **Quête Déficit & Poids** basé sur Mifflin-St Jeor, et module **Tendances**).
- **`/dvd`** *(à venir)* : entrée préparée **DVDthèque Famille** (accent `#f59e0b`, badge **« Bientôt »**, non cliquable).

---

## 1. Vue d'ensemble & Architecture technique

| Élément | Détail |
| :--- | :--- |
| **Framework** | Next.js `15.5.31` (App Router) + React `19.1.0` + TypeScript strict |
| **Styles & Icônes** | Tailwind CSS `3.4.17` + `lucide-react` + `recharts` (Module 3) |
| **Base de données** | Supabase (`@supabase/supabase-js`) avec **fallback automatique `localStorage`** |
| **Portail multi-apps** | `src/app/page.tsx` affiche les applications déclarées dans `src/lib/apps.ts` (`PORTAL_APPS`) avec des balises natives `<a href="...">` (et **non** `<Link>`) pour les apps actives afin que Safari iOS recharge intégralement `<link rel="manifest">` et `<meta name="apple-mobile-web-app-title">` avant un ajout *Sur l'écran d'accueil*. Entrée active : `Suivi Nutrition & Quête` (`/nutrition`, accent `#10b981`). Entrée future : `DVDthèque Famille` (`/dvd`, accent `#f59e0b`, badge `Bientôt`, `<div>` non cliquable). |
| **Isolation des sous-apps** | `/nutrition` est totalement autonome : **aucun lien, bouton ni redirection de retour vers `/`** depuis `/nutrition` (ni depuis les futures sous-apps). Les clés `localStorage` existantes (`suivi_local_db_v1`, `suivi_active_profile_id`, `suivi_family_pin_unlocked`) restent inchangées. |
| **PWA & iOS** | Helper `src/lib/pwa.ts` (`createSubAppManifest`, `createManifestResponse`, `display: 'standalone'`). Manifest minimal global `src/app/manifest.ts` pour `/` (`id: '/'`, `start_url: '/'`, `scope: '/'`, `short_name: 'Famille'`). Sous-app `/nutrition` : `src/app/nutrition/layout.tsx` (`title: 'Suivi Nutrition & Quête'`, `manifest: '/nutrition/manifest.webmanifest'`, `appleWebApp` avec `capable: true`, `title: 'Nutrition'`, `statusBarStyle: 'black-translucent'`), `src/app/nutrition/manifest.webmanifest/route.ts` (`start_url: '/nutrition'`, `scope: '/nutrition'`, `id: '/nutrition'`, `short_name: 'Nutrition'`), et réaffirmation de `metadata.manifest` dans `src/app/nutrition/page.tsx` pour contourner l'injection de `app/manifest.ts` sur les segments `layout` par Next.js 15. `src/app/layout.tsx` ne conserve que le global (`globals.css`, viewport, fond `#09090b`, anti-zoom Safari iOS `font-size: 16px`, `PinGate`). Icônes SVG (`public/icon.svg`, `public/icon-maskable.svg`), `inputMode="decimal"` sur les champs numériques (virgule `,` acceptée) et safe-area `pb-[calc(env(safe-area-inset-bottom)+1rem)]`. |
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

## 7. Configuration, Scripts & Déploiement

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
| `npm test` | Exécute les tests unitaires métier & PWA (`src/lib/__tests__/domain.test.ts` + `src/lib/__tests__/pwa.test.ts` — **51 tests**) |
| `npm run typecheck` | Vérification TypeScript stricte (`tsc --noEmit`) |
| `npm run build` | Compile le build de production optimisé pour Vercel |
| `npm run start` | Lance le serveur de production après `npm run build` |

### Déploiement Supabase + Vercel
1. Créer un projet Supabase et exécuter l'intégralité de `supabase/schema.sql` dans le **SQL Editor** (sur une base déjà existante, exécuter `supabase/migrations/20261222_add_sugar_source_macro_targets_and_trends.sql` puis `supabase/migrations/20261223_add_food_default_quantity.sql`).
2. Importer le dépôt sur Vercel et configurer `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (**clé publique uniquement**) et optionnellement `NEXT_PUBLIC_FAMILY_PIN`.
3. Déployer : sur iOS/Android, ouvrir `/` pour choisir une application (ou ouvrir directement `/nutrition`), puis choisir *Sur l'écran d'accueil* pour installer chaque sous-app en PWA autonome.
