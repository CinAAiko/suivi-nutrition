# Suivi Nutrition & Quête — Documentation complète des fonctionnalités

Application web **PWA mobile-first** en mode sombre permettant le suivi des **macronutriments**, la gestion d'un **catalogue d'aliments** et de **recettes partagées** entre 2 profils famille, ainsi qu'un module **Quête Déficit & Poids** basé sur la formule de Mifflin-St Jeor.

---

## 1. Vue d'ensemble & Architecture technique

| Élément | Détail |
| :--- | :--- |
| **Framework** | Next.js `15.5.31` (App Router) + React `19.1.0` + TypeScript strict |
| **Styles & Icônes** | Tailwind CSS `3.4.17` + `lucide-react` |
| **Base de données** | Supabase (`@supabase/supabase-js`) avec **fallback automatique `localStorage`** |
| **PWA** | `src/app/manifest.ts` (`display: standalone`, `theme_color: #09090b`), métadonnées iOS (`apple-mobile-web-app-capable`, `black-translucent`) et icônes SVG (`public/icon.svg`, `public/icon-maskable.svg`) |
| **Design System** | Fond `#09090b`, cartes `#121216`, bordures `#27272a`, coins `rounded-2xl` / `rounded-3xl`, barre basse flottante glassmorphism (`backdrop-blur-md`) |
| **Dates locales** | Colonne `local_date` (`DATE`, format `YYYY-MM-DD`, fuseau local / repli `Europe/Zurich`) sur les repas, pesées et exclusions de jours afin d'éviter tout décalage UTC autour de minuit |
| **Accès famille (optionnel)** | Si `NEXT_PUBLIC_FAMILY_PIN` (4 chiffres) est défini, un clavier PIN s'affiche une seule fois et est mémorisé en `localStorage`. Sinon, l'application s'ouvre directement sans authentification bloquante |

### Règles de périmètre strictes
- **8 macronutriments uniquement** (aucun micronutriment ni vitamine nulle part : DB, UI, types, prompt IA JSON) :
  - **Protéines (g)** — `#3b82f6` / `#38bdf8` (bleu)
  - **Calories (kcal)** — `#ef4444` (rouge)
  - **Glucides (g)** — `#22d3ee` (cyan)
  - **dont Sucres (g)** — `#f43f5e` (rose/rouge foncé)
  - **Lipides (g)** — `#eab308` (jaune)
  - **dont Saturés (g)** — `#f97316` (orange)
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
- **Basculer entre les 2 modules** : **Suivi Alimentaire** (accent `#10b981`) et **Quête Déficit & Poids** (accent `#f97316`).
- **Vérifier le mode de stockage actif** (`Supabase connecté` ou `Mode local (localStorage)`).

### Répartition des données
- **Partagées entre les 2 profils** :
  - Catalogue d'aliments (`foods`).
  - Recettes composées (`recipes` et `recipe_items`).
- **Séparées par `profile_id`** :
  - Repas enregistrés & historique (`meals` et `meal_items`).
  - Journal des pesées manuelles (`weight_logs`).
  - Surcharges manuelles des jours de la Quête (`quest_day_settings`).
  - Paramètres physiologiques, objectifs de poids et tous les calculs de la Quête.

---

## 3. Module 1 : Suivi Alimentaire (accent `#10b981`)

La barre basse flottante contient **4 onglets** : `Repas & Aliments` · `Aliments` · `Recettes` · `Historique`.

### A. Onglet `Repas & Aliments` (`src/components/nutrition/MealComposerTab.tsx`)
Permet de composer et d'enregistrer un repas :
1. **Date & Heure** : sélecteur `local_date`, sélecteur d'heure (`HH:mm`), et bouton vert circulaire de remise à l'heure actuelle.
2. **Zone `Composer mon repas`** :
   - État vide dédié si aucun aliment n'est ajouté.
   - Chaque ligne affiche le nom, le badge `✓ Sûr` ou `Estimation`, les macros compactes, un champ d'édition rapide de quantité (supporte la virgule décimale française `,`) et un bouton de suppression.
   - **Recalcul sans perte** : chaque élément en brouillon conserve `baseQuantity` et `baseMacros`, ce qui garantit que vider un champ (`0`) puis saisir une nouvelle quantité recalcule toujours les macros au prorata exact.
3. **Sélecteur de source à 3 modes** + **Segmented control Précision** (`Valeur Exacte` vs `Estimation (IA / Café...)`) :
   - **`Catalogue`** (aliments et recettes partagés) :
     - Recherche instantanée et pills de filtre (`Tous`, `Recettes`, `Protéiné`, `Plaisir Solide`, `Plaisir Boisson`, `Repas`).
     - État vide avec raccourcis vers `Ouvrir Aliments`, `Aller à Manuel` et `Ouvrir Recettes`.
     - Édition rapide d'un aliment partagé via l'icône crayon (modale `EditFoodModal`).
     - Pour une **recette** : choix de la quantité en `portion` ou en `g` / `ml` (si un poids total est renseigné), plus option **« Décomposer les ingrédients »** pour insérer chaque ingrédient individuellement et ajuster un dosage.
   - **`Manuel`** (saisie libre) :
     - Nom, toggle `Solide (g)` / `Boisson (ml)`, quantité + unité (`g`, `ml`, `unité`), base de référence (`100g/ml` vs `1 Unité`).
     - Grille 2 colonnes des **8 macronutriments** avec bordures colorées.
     - Encart orange/brun **`APPORTS TOTAUX CALCULÉS AU PRO RATA`** mis à jour en temps réel.
     - Case à cocher optionnelle `Enregistrer aussi dans le catalogue partagé` (avec pills de catégories).
     - **Outils IA / JSON** :
       - `Copier prompt` : copie un prompt strict demandant **uniquement** un objet JSON de 12 clés (`name`, `food_type`, `ref_basis`, `categories`, et les 8 macronutriments).
       - `Coller & Remplir JSON` : lit le presse-papiers (ou ouvre une modale de collage manuel si le navigateur refuse l'accès), supprime d'éventuelles balises markdown ```` ```json ````, valide les types/nombres `>= 0` et remplit automatiquement le formulaire.
   - **`Historique`** (copie rapide d'entrées passées du profil actif) :
     - Sous-mode **`Aliments passés`** : appel à la RPC `search_past_meal_items` (limitée à 50 résultats récents) avec bouton `+ Ajouter` en 1 tap.
     - Sous-mode **`Repas complets`** : charge tout un repas passé dans le compositeur courant pour ajustement avant enregistrement.
4. **Bas du formulaire** :
   - Toggle `Afficher l'estimation totale du repas`.
   - Carte **`Synthèse du Repas`** (4 macros principales + 4 secondaires).
   - Champs optionnels `Titre du repas` (auto-généré si vide) et `Note / Commentaire`.
   - Bouton principal vert **`Enregistrer le Repas`**.
   - Bouton secondaire **`Enregistrer aussi comme recette`** (ouvre l'éditeur de recette pré-rempli avec la composition actuelle).

### B. Onglet `Aliments` (`src/components/nutrition/FoodsTab.tsx`)
Gestion complète du catalogue partagé (`foods`) :
1. **En-tête** : titre `Catalogue d'Aliments`, badge compteur (`X aliments · Partagé famille`) et bouton vert **`+ Nouvel aliment`**.
2. **Recherche, filtres et tri** (via la fonction pure `filterAndSortFoods`) :
   - Recherche instantanée par nom.
   - Pills catégories : `Tous`, `Protéiné`, `Plaisir Solide`, `Plaisir Boisson`, `Repas`.
   - Filtre secondaire compact par type : `Tous` / `Solide` / `Boisson`.
   - Tri : `A → Z`, `Plus récents`, `Kcal ↑`, `Kcal ↓`, `Protéines ↓`.
3. **Affichage & État vide** :
   - Catalogue vide : boutons **`+ Créer un premier aliment`** et **`Coller un JSON`** (parse directement le presse-papiers et pré-remplit la modale).
   - Cartes aliment : nom, badge/icône `Solide` ou `Boisson`, badges catégories, base de référence (`/ 100g`, `/ 100ml` ou `/ unité`), et 4 macros principales. **Au tap sur une carte**, les 4 macros secondaires (`dont Sucres`, `dont Saturés`, `Fibres`, `Sel`) se déplient/replient.
4. **Actions sur chaque carte** (modale réutilisable `FoodFormModal.tsx`) :
   - **`Ajouter au repas`** : bascule vers `Repas & Aliments` avec l'aliment présélectionné en mode `Catalogue`.
   - **`Modifier`** : édite la fiche dans `foods` (sans modifier rétroactivement les repas et recettes figés).
   - **`Dupliquer`** : ouvre la modale de création pré-remplie (`Nom (copie)`).
   - **`Supprimer`** : suppression avec confirmation (`ConfirmDialog`) ; les repas et recettes existants conservent leurs données (`food_id` passe à `NULL`).

### C. Onglet `Recettes` (`src/components/nutrition/RecipesTab.tsx`)
Création et réutilisation de recettes composées partagées entre les 2 profils :
1. **Liste des recettes** : recherche, filtres catégories, badge `✓ Sûr` (si tous les ingrédients sont exacts) ou `Estimation (X/N estimés)` (si au moins 1 ingrédient est estimé), nombre d'ingrédients, nombre de portions, macros **par portion**, **totales** et **`/100g ou 100ml`** (si poids total défini).
2. **Actions** : `Ajouter à un repas` (présélectionne la recette dans `Repas & Aliments`), `Modifier`, `Dupliquer`, `Supprimer` (avec confirmation).
3. **Créateur / Éditeur de Recette** :
   - Nom, catégories, note optionnelle, toggle `Solide` / `Liquide`.
   - **Portionnement** : nombre de portions (accepte les décimales) et poids total cuit/final optionnel avec bouton rapide **`Utiliser la somme`** des ingrédients en `g`/`ml`.
   - **3 sources d'ingrédients combinables dans la même recette** : `Catalogue` (aliment partagé), `Historique` (entrée passée ou import en 1 clic de tous les ingrédients d'un repas complet), `Manuel / Est.` (avec outils IA JSON).
   - Chaque ingrédient conserve son badge d'origine (`Catalogue`, `Historique`, `Manuel`) et son badge `✓ Sûr` / `Estimation`, avec quantité ajustable et suppression.
   - **Synthèse en direct (3 vues)** : `Par portion` · `Total recette` · `Pour 100g / 100ml` (si poids renseigné).
   - **Immutabilité de l'historique** : modifier ou supprimer une recette ne modifie jamais les repas déjà enregistrés dans `meal_items`.

### D. Onglet `Historique` (`src/components/nutrition/MealHistoryTab.tsx`)
- Repas du profil actif groupés par `local_date` (en-têtes en français long, ex. `vendredi 18 décembre 2026`) avec total calorique de la journée.
- Chaque carte affiche : heure en vert, titre, badge `✓ Sûr` ou `Estimation`, résumé macros et section `ALIMENTS DU REPAS (N)`.
- **Actions par repas** :
  - **Copier** (menu rapide à 3 options) : *Copier à aujourd'hui (maintenant)*, *Copier vers une date/heure au choix*, *Charger dans « Repas & Aliments » pour ajuster*.
  - **Enregistrer en recette** : ouvre l'éditeur de recette pré-rempli avec les aliments du repas.
  - **Modifier (crayon)** : ouvre la modale plein écran **`Modifier le Repas`** (`EditMealModal.tsx`) — édition date/heure/titre/exactitude, synthèse recalculée en temps réel, modification quantité/unité/`Sûr`/`Approx.` ou suppression d'aliments, bloc cyan d'ajout d'aliment supplémentaire (`Catalogue` / `Entrée Libre` / `Historique`), et bouton rouge de suppression du repas entier.
  - **Supprimer (corbeille)** : suppression avec confirmation.
- **Action rapide par aliment individuel** : icône `Copier` ouvrant 3 choix — *Ajouter au repas en cours*, *Ajouter au catalogue partagé* (normalisé `/100g` ou `/unité`), ou *Envoyer dans une nouvelle recette*.

---

## 4. Module 2 : Quête Déficit & Poids (accent `#f97316`)

La barre basse flottante contient **4 onglets** : `Quête` · `Paliers` · `Historique` · `Réglages`.

### A. Formules & Règles de calcul (`src/lib/quest.ts`)
- **Âge** : calculé dynamiquement à partir de `birth_date` et de la date locale du jour.
- **BMR (Métabolisme de base — Mifflin-St Jeor)** :
  - Homme : `10 × poids_kg + 6.25 × taille_cm − 5 × âge + 5`
  - Femme : `10 × poids_kg + 6.25 × taille_cm − 5 × âge − 161`
- **Socle Quotidien** : `Math.round(BMR × activity_factor)` (`activity_factor` par défaut : `1.2`).
- **Équivalent graisse** : `7 700 kcal / kg` (`1 g ≈ 7.7 kcal`).
- **Delta Initial** : `(start_weight_kg − target_weight_kg) × 7 700`.
- **Déficit d'un jour compté** : `Socle Quotidien − calories_ingérées_ce_jour` (négatif en cas de surplus).
- **Règles strictes anti-surcharge & anti-faux déficit** :
  - Les totaux journaliers entre `start_date` (J0) et aujourd'hui sont agrégés par **une seule RPC SQL** (`get_daily_calories`) groupée par `local_date`.
  - Un repas vide sans aucun `meal_items` n'est jamais compté comme un repas valide.
  - Un jour entre dans le cumul et dans le dénominateur de **`RYTHME MOYEN`** **uniquement** s'il a **`meal_count > 0`** **ET** **`is_ignored = false`**. Les jours vides ou ignorés comptent pour `0 kcal`.
- **Indicateurs dérivés** :
  - `Reste à perdre` = `Delta Initial − Déficit Cumulé Total`
  - `% accompli` = `(Déficit Cumulé Total / Delta Initial) × 100` (borné entre `0` et `100`)
  - `Poids estimé (par déficit)` = `start_weight_kg − (Déficit Cumulé Total / 7 700)`
  - `Niveau` = `Math.floor(Math.max(0, Déficit Cumulé Total) / 7 700) + 1`

### B. Onglet `Quête` (`src/components/quest/QuestOverviewTab.tsx`)
Si le profil physiologique ou l'objectif (`start_weight_kg > target_weight_kg`) est incomplet, un encart indique les champs manquants avec un raccourci vers `Réglages`. Sinon, 5 cartes s'affichent :
1. **Carte Niveau** : flamme verte, badge `NIV. X`, kilos de graisse perdus, et badge `POIDS ACTUEL`.
2. **Carte `CUMUL DEPUIS J0`** : jours comptés / totaux, déficit cumulé cyan (`+X kcal`), équivalent graisse orange (`−X g de gras pur`), encart `RYTHME MOYEN` (`/ jour compté`), équation `DELTA INITIAL − DÉFICIT GAGNÉ = RESTE À PERDRE`, barre de progression (`J0` → `% accompli` → `Cible`), et comparaison `Poids estimé (par déficit)` vs `Poids balance`.
3. **Carte `AUJOURD'HUI`** : jauge circulaire SVG (dégradé vert → jaune → orange → rouge) gérant distinctement les états `Jour ignoré`, `En attente (0 kcal)` et déficit/surplus actif ; 2 sous-cartes `SOCLE QUOTIDIEN` (orange) et `INGÉRÉ AUJOURD'HUI` (vert) ; bouton rapide `Ignorer aujourd'hui` / `Recompter aujourd'hui`.
4. **Carte `PALIER EN COURS #X`** : palier neutre de 1 kg (`Palier #X (poids cible)`), barre violet/rose, `X kcal validés`, `X / 7 700 kcal restants`, `Impact du jour`.
5. **Carte `REPAS DU SUIVI NUTRITIONNEL`** : liste des repas du jour provenant du Module 1 avec bouton `Actualiser`.

### C. Onglet `Paliers` (`src/components/quest/MilestonesTab.tsx`)
- Génère automatiquement les tranches neutres de 1 kg (`Palier #1`, `Palier #2`, ...) entre `start_weight_kg` et `target_weight_kg`.
- Chaque palier affiche son poids cible, sa jauge sur `7 700 kcal` et son statut (`Atteint`, `En cours`, `À venir`).

### D. Onglet `Historique` (`src/components/quest/QuestHistoryTab.tsx`)
- Bandeau récapitulatif : `X jours comptés · Y jours vides · Z jours ignorés`.
- Liste du jour le plus récent jusqu'à J0 : date, nombre de repas, `Socle`, `Ingéré`, `Déficit` (`—` si vide ou ignoré), `Cumul`, et poids relevé ce jour (si présent).
- **Toggle `Compter` / `Ignorer`** sur chaque jour (persisté dans `quest_day_settings`, avec note/raison optionnelle) : tout changement recalcule instantanément les cumuls, moyennes, restes et paliers.

### E. Onglet `Réglages` (`src/components/quest/QuestSettingsTab.tsx`)
1. **Objectifs de poids** : `Poids de départ (J0)` et `Poids objectif` avec boutons rapides `−1 kg`, `−0.1 kg`, `+0.1 kg`, `+1 kg` et aperçu `DELTA À PERDRE` / `DELTA CALORIES (7 700/kg)`.
2. **Date de départ (J0)** : sélecteur de date + raccourcis `Aujourd'hui`, `Hier`, `−7 jours`, `−14 jours`.
3. **Poids actuel (saisie manuelle uniquement)** : affichage du dernier relevé, champ numérique et bouton cyan `Appliquer` (ajoute une entrée dans `weight_logs` et met à jour `profiles.current_weight_kg`).
4. **Paramètres physiologiques** : nom du profil, sexe (`Homme` / `Femme`), taille (cm), date de naissance (âge affiché en direct), facteur d'activité (défaut `1.2`).
5. **Encart récapitulatif Mifflin-St Jeor** : formule affichée en clair, `BMR (Repos strict)` en bleu et `Socle Quotidien` en orange.
6. **Bouton `Recalculer et synchroniser tout`** : sauvegarde le profil et recharge tous les indicateurs de la Quête.

---

## 5. Schéma Supabase (`supabase/schema.sql`) & Fallback local

### Tables (8)
| Table | Portée | Rôle |
| :--- | :--- | :--- |
| `profiles` | 2 profils famille | Nom, sexe, taille, date de naissance, poids départ/actuel/cible, `activity_factor`, `start_date` |
| `foods` | Partagée | Catalogue d'aliments (type, catégories, base `per_100`/`per_unit`, 8 macros) |
| `recipes` | Partagée | En-tête de recette (nom, catégories, portions, poids total optionnel, `is_liquid`, note) |
| `recipe_items` | Partagée (`ON DELETE CASCADE`) | Ingrédients figés d'une recette (`source_type`: `catalog`/`history`/`manual`, `is_exact`, 8 macros) |
| `meals` | Par `profile_id` | Repas enregistrés avec `consumed_at` et `local_date` |
| `meal_items` | Par repas (`ON DELETE CASCADE`) | Aliments/recettes consommés (macros figées, `unit`: `g`/`ml`/`unité`/`portion`, `is_exact`) |
| `weight_logs` | Par `profile_id` | Historique des pesées manuelles (`weight_kg`, `local_date`, `recorded_at`) |
| `quest_day_settings` | Par `(profile_id, local_date)` | Jours ignorés manuellement (`is_ignored`, `reason`) |

### Index & Fonctions RPC SQL
- **Index** : `meals(profile_id, local_date DESC)`, `meal_items(meal_id)`, `recipe_items(recipe_id)`, `weight_logs(profile_id, local_date DESC)`.
- **`get_daily_calories(p_profile_id, p_start_date, p_end_date)`** : retourne `(local_date, total_calories, meal_count)` en excluant les repas vides (`INNER JOIN meal_items` + `HAVING COUNT(mi.id) > 0`).
- **`search_past_meal_items(p_profile_id, p_query, p_limit)`** : retourne les `meal_items` récents du profil (filtrage `ILIKE`, limite par défaut `50`, max `100`).
- **RLS** : activée sur les 8 tables avec policies permissives pour la V1 familiale.

### Fallback `localStorage` (`src/lib/dataStore.ts`)
- Si `NEXT_PUBLIC_SUPABASE_URL` ou `NEXT_PUBLIC_SUPABASE_ANON_KEY` est absent, toute l'API passe automatiquement en mode `localStorage` avec un comportement strictement identique (y compris la recherche limitée à 50, l'exclusion des repas vides dans les totaux journaliers et le figeage de l'historique).
- Les accès `window.localStorage` sont protégés par `typeof window.localStorage?.getItem === 'function'` pour une compatibilité SSR propre avec Node.js v25+.

---

## 6. Configuration, Scripts & Déploiement

### Variables d'environnement (`.env.local` / Vercel)
Voir `.env.local.example` :
```env
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
NEXT_PUBLIC_FAMILY_PIN=
```

### Commandes utiles
| Commande | Description |
| :--- | :--- |
| `npm run dev` | Démarre le serveur de développement Next.js |
| `npm test` | Exécute les tests unitaires métier (`src/lib/__tests__/domain.test.ts` — 14 tests) |
| `npm run typecheck` | Vérification TypeScript stricte (`tsc --noEmit`) |
| `npm run build` | Compile le build de production optimisé pour Vercel |
| `npm run start` | Lance le serveur de production après `npm run build` |

### Déploiement Supabase + Vercel
1. Créer un projet Supabase et exécuter l'intégralité de `supabase/schema.sql` dans le **SQL Editor**.
2. Importer le dépôt sur Vercel et configurer `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (et optionnellement `NEXT_PUBLIC_FAMILY_PIN`).
3. Déployer : sur iOS/Android, ouvrir l'URL puis choisir *Sur l'écran d'accueil* pour installer la PWA.
