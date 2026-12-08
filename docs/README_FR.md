<div align="center">
  <img src="../assets/logo.svg" width="72" height="72" alt="Logo Agy Powertools" />
  <h1>Agy Powertools</h1>
  <p><strong>Plugin d'amélioration local pour Antigravity 2.0</strong></p>
  <p>13 langues d'interface, statistiques de contexte et d'utilisation, changement multi-compte, estimation de quota, proxy sans TUN, synchronisation multi-appareils, prise en charge SSH et WSL2, sous-agents sur modèles tiers</p>
  <!-- plugin-badges:start -->
  <p>
    <a href="https://github.com/WhiteBr1ck/agy-powertools/releases"><img src="https://img.shields.io/github/v/release/WhiteBr1ck/agy-powertools?label=Release&color=2563eb" height="20" alt="Release" /></a>
    <a href="https://github.com/WhiteBr1ck/agy-powertools/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/WhiteBr1ck/agy-powertools/ci.yml?label=CI" height="20" alt="CI" /></a>
    <a href="../LICENSE"><img src="https://img.shields.io/github/license/WhiteBr1ck/agy-powertools?label=License&color=16a34a" height="20" alt="Licence MIT" /></a>
    <img src="https://img.shields.io/badge/Antigravity-2.33--2.38%2B-0f172a" height="20" alt="Antigravity 2.33-2.38+" />
    <img src="https://img.shields.io/badge/Node.js-%3E%3D22.13-339933" height="20" alt="Node.js >= 22.13" />
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20WSL2-475569" height="20" alt="Plateforme" />
  </p>
  <!-- plugin-badges:end -->
  <p><a href="../README.md">简体中文</a> | <a href="README_ZH_TW.md">繁體中文</a> | <a href="../README_EN.md">English</a> | <strong>Français</strong> | <a href="README_JA.md">日本語</a> | <a href="README_KO.md">한국어</a> | <a href="README_DE.md">Deutsch</a> | <a href="README_ES.md">Español</a> | <a href="README_RU.md">Русский</a> | <a href="README_VI.md">Tiếng Việt</a> | <a href="README_PT_BR.md">Português (BR)</a> | <a href="README_TR.md">Türkçe</a> | <a href="README_TH.md">ไทย</a></p>
  <p>
    <a href="#captures-décran">Captures d'écran</a> |
    <a href="#fonctionnalités">Fonctionnalités</a> |
    <a href="#stable-vs-bêta">Stable vs Bêta</a> |
    <a href="#installation">Installation</a> |
    <a href="#configuration">Configuration</a> |
    <a href="#historique-des-versions">Historique des versions</a>
  </p>
</div>

<p align="center">
  <img src="./images/hero-workspace.png" alt="Espace de travail Agy Powertools" width="100%" />
</p>

> Se raccorde à Antigravity 2.0 via l'interface locale de débogage et lit les bases de données de session et journaux locaux en lecture seule. Il ne modifie pas les fichiers d'installation du client et n'ouvre aucune page web externe.

---

## Captures d'écran

<table>
  <tr>
    <th width="50%">Indicateurs de saisie, quota double anneau et barre Git</th>
    <th width="50%">Progression, quota et sous-agents dans Aperçu</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-composer.png" alt="Fenêtres de contexte, vitesse, quota et barre Git de la zone de saisie" width="100%" />
      <p>Consultez la répartition du contexte, les doubles courbes de vitesse récente et de taux de cache, ainsi que les quotas 5 heures et hebdomadaire (avec repère de rythme sur 7 jours en Bêta) près de la zone de saisie, avec une barre de branche Git optionnelle au-dessus de la saisie (Bêta).</p>
    </td>
    <td>
      <img src="./images/card-overview-panel.png" alt="Progression des tâches, quota et sous-agents dans Aperçu" width="100%" />
      <p>Affiche les barres de progression en direct, les listes de tâches, le nombre d'appels d'outils, les quotas du compte actif et les sous-agents liés dans le panneau Aperçu à droite, avec épinglage en fenêtre étroite.</p>
    </td>
  </tr>
  <tr>
    <th>Aperçu de l'utilisation (Clair)</th>
    <th>Aperçu de l'utilisation (Sombre)</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-dashboard-light.png" alt="Aperçu de l'utilisation en thème clair" width="100%" />
      <p>Résume les requêtes, tokens, taux de succès du cache, coût estimé, carte d'activité et état de santé des modèles pour le cycle de quota hebdomadaire en cours, avec filtres par compte et source.</p>
    </td>
    <td>
      <img src="./images/card-dashboard-dark.png" alt="Aperçu de l'utilisation en thème sombre" width="100%" />
      <p>Suit automatiquement les thèmes clair et sombre du client, en comparant la part des tokens, la part des coûts, le taux de succès du cache et le délai avant premier token entre modèles.</p>
    </td>
  </tr>
  <tr>
    <th>Événements de requête et filtres de source</th>
    <th>Changement multi-compte, comptes à rebours et courbes de consommation (Désactivé par défaut)</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-requests.png" alt="Événements de requête et filtres de source" width="100%" />
      <p>Filtrez chaque requête par compte, source, modèle, conversation et résultat, en signalant les chutes de cache à court intervalle, les compactages et le routage effectif du modèle de réponse (Bêta).</p>
    </td>
    <td>
      <img src="./images/card-accounts.png" alt="Changement multi-compte et courbes de consommation des quotas" width="100%" />
      <p>Enregistrez et permutez plusieurs comptes Google localement via les trousseaux du système d'exploitation, avec les quotas 5 heures et hebdomadaire, les comptes à rebours de réinitialisation et les courbes de consommation locales (Bêta).</p>
    </td>
  </tr>
  <tr>
    <th>Paramètres par catégories, 13 langues et thèmes personnalisés</th>
    <th>Options de compte, proxy sans TUN et contrôle des mises à jour</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-settings.png" alt="Paramètres par catégories et thèmes CSS personnalisés" width="100%" />
      <p>Six onglets thématiques avec recherche transversale, 13 langues d'interface, polices locales et graisses, mise en page compacte, teinte des bulles utilisateur et CSS personnalisé multi-thèmes.</p>
    </td>
    <td>
      <img src="./images/card-proxy.png" alt="Options de compte et paramètres du proxy sans TUN" width="100%" />
      <p>Acheminez Antigravity via un proxy HTTP ou SOCKS5 sans TUN à l'échelle du système, avec détection automatique du proxy local, test de connectivité et raccourcis de lancement direct sous Windows.</p>
    </td>
  </tr>
  <tr>
    <th>IA avancée et sous-agents externes (Bêta, désactivé par défaut)</th>
    <th>Synchronisation multi-appareils, WebDAV et canaux de mise à jour</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-ai-assist.png" alt="Fonctions IA avancées et sélecteur de modèle multicolonne" width="100%" />
      <p>Inclut la traduction de la réflexion, la traduction automatique des titres, la prédiction d'intention dans la zone de saisie, l'amélioration de prompt et des sous-agents MCP adossés à Codex local, Claude Code CLI ou des modèles personnalisés.</p>
    </td>
    <td>
      <img src="./images/card-channels.png" alt="Synchronisation système et changement de canal de mise à jour" width="100%" />
      <p>Agrégez l'utilisation entre appareils via un dossier partagé ou SSH, synchronisez les paramètres non sensibles via WebDAV (Bêta) et basculez entre les canaux Stable et Bêta dans À propos.</p>
    </td>
  </tr>
</table>

---

## Fonctionnalités

- **13 langues d'interface** : prend en charge le chinois simplifié et traditionnel, l'anglais, le français, le japonais, le coréen, l'allemand, l'espagnol, le russe, le vietnamien, le portugais brésilien, le turc et le thaï dans les menus, boîtes de dialogue, paramètres et panneaux Swarm sans modifier le texte des conversations ni les blocs de code ; prend en charge le rechargement à chaud de `custom-i18n.json`.
- **Indicateurs de contexte, de vitesse et de quota** : affiche la répartition par catégorie de contexte, la réutilisation du cache et le nombre de compactages près de la zone de saisie, ainsi que les doubles courbes de débit et de taux de cache, le délai avant premier token, les anneaux concentriques optionnels de quota `5h + Hebdo` et le halo périphérique.
- **Tableau de bord local d'utilisation et synchronisation multi-appareils** : ajoute une page `Powertools` dans la barre latérale (et un aperçu rapide optionnel dans la barre de titre) réunissant l'utilisation du client de bureau et de `agy` CLI, avec 16 devises d'affichage aux taux de change en direct et une agrégation optionnelle entre appareils via dossier partagé ou SSH (le contenu des conversations n'est jamais synchronisé).
- **Mise en page, recherche plein texte et Aperçu** : propose un espacement compact, la teinte des bulles utilisateur, le choix de polices locales et le CSS personnalisé ; étend la recherche native aux corps de messages, blocs de code et commandes de terminal ; affiche la progression des tâches, l'état des sous-agents et les quotas dans Aperçu, ainsi que le compteur de messages non lus dans la barre des tâches lorsque des conversations en arrière-plan se terminent.
- **Actions de session et aides à la saisie** : créez une branche de conversation depuis n'importe quelle réponse, modifiez les messages envoyés sur place, exportez les conversations en Markdown, ouvrez des fichiers dans des éditeurs externes avec saut de ligne via **Ouvrir avec >**, déposez des dossiers pour créer des projets, convertissez les fichiers locaux de plus de 20 Mo en mentions natives et transformez en option les longs textes collés en pièces jointes `.txt`.
- **Changement multi-compte et proxy sans TUN (désactivés par défaut)** : isole plusieurs comptes Google via le Gestionnaire d'informations d'identification Windows, le Trousseau macOS ou Linux Secret Service avec bascule automatique optionnelle à l'épuisement et une vue double fenêtre réservée à Gemini ; achemine Antigravity via HTTP ou SOCKS5 avec détection de proxy local, tests de connectivité et option Forcer HTTP/1.1.
- **Prise en charge SSH distant et WSL2** : lit les sessions distantes et la télémétrie d'utilisation dans les fenêtres SSH de bureau sans rien installer sur le serveur ; gère le pont inter-système Windows + WSL2, l'isolation des identifiants et les relances.
- **Fonctions IA expérimentales (désactivées par défaut)** : propose la traduction de la réflexion (moteur intégré sans connexion ou modèle IA personnalisé), la traduction automatique des titres de nouvelles conversations, la prédiction d'intention en ligne avec `Tab`, des fournisseurs personnalisés sur 4 protocoles (OpenAI, OpenAI Responses, Anthropic, Gemini) et des sous-agents externes MCP alimentés par Codex local ou des modèles personnalisés.

---

## Stable vs Bêta

Powertools maintient deux canaux de publication, **Stable** et **Bêta**, qui partagent les mêmes paramètres locaux et données d'utilisation.

| Élément | Stable | Bêta |
| --- | --- | --- |
| Branche de version | `v2.19.x` | `v2.20.0-beta.x` |
| Canal par défaut | Actif lors d'une nouvelle installation | Activation volontaire dans les Paramètres |
| Rythme de publication | Plus régulier, centré sur les correctifs vérifiés et la compatibilité client | Plus fréquent, introduisant de nouvelles fonctions en cours de stabilisation |
| Recommandé pour | Le travail quotidien où un comportement prévisible prime | Tester les prochaines fonctionnalités et partager des retours |

### Comment changer de canal

1. Ouvrez **Powertools -> Paramètres** et descendez jusqu'à la section **À propos** en bas de n'importe quel onglet de paramètres (par exemple **Système** ou **Comptes et proxy**).
2. Réglez **Canal de mise à jour** sur **Bêta** ou **Stable**, puis cliquez sur **Vérifier les mises à jour** pour installer.
3. Revenir de Bêta à Stable **n'impose aucune rétrogradation**. Le plugin reste sur votre version actuelle jusqu'à la publication d'une version Stable plus récente. Le changement de canal conserve vos paramètres, comptes enregistrés et historique d'utilisation local.

### Fonctionnalités actuellement exclusives à v2.20 Bêta

Les fonctionnalités suivantes sont actuellement disponibles dans `v2.20.0-beta.x` et passeront dans le canal Stable après validation :

- **Espace de travail et aperçus hors ligne** : barre d'état Git et sélecteur de branche dans la zone de saisie (ouvrir le dossier de l'espace de travail, rechercher et changer de branche locale, consulter les checkouts worktree, désactivé par défaut) ; aperçu Office hors ligne pour `.xlsx`, `.csv`, `.tsv` et `.docx` (désactivé par défaut) ; aperçu HTML local dans le navigateur intégré (désactivé par défaut).
- **Aides IA et sous-agents externes** : backend local **Claude Code CLI** pour les sous-agents externes ; sélecteur unifié multicolonne de fournisseur, modèle et niveau de raisonnement ; améliorateur de prompt dans la zone de saisie (`Alt+Shift+E` par défaut avec enregistrement de raccourci personnalisé et restauration en un clic, désactivé par défaut) ; langue cible de traduction distincte et prompt personnalisé pour la traduction des titres de la barre latérale.
- **Planification des quotas et sources supplémentaires** : repère de rythme local sur 7 jours pour le quota hebdomadaire et budget quotidien indicatif ; instantanés hors ligne de quota, notes de compte et courbes de consommation ouvrables au clic ; sources d'utilisation supplémentaires configurables (activer/désactiver la fusion `agy` CLI, inclure les sessions locales T3 Code Antigravity ACP et inclure en option les modèles de pré-contrôle de sécurité) ; observation du modèle de réponse effectif et de la variante de routage dans les statistiques et les événements de requête.
- **Thèmes, synchronisation et options d'interface** : gestionnaire CSS personnalisé multi-thèmes (4 préréglages intégrés dont `pixel-mascots`, fichiers `.css` par thème et réinitialisation de préréglage) ; synchronisation WebDAV des paramètres non sensibles, thèmes CSS, dictionnaires personnalisés et notes de compte ; plafond de fréquence d'images des animations sous macOS (15 à 60 FPS) ; préfixes de date de création dans la barre latérale, dépliage automatique des blocs de réflexion principaux, repli automatique des cartes d'outils MCP ; répertoire curaté d'extensions compagnes avec détection locale.

---

## Fonctionnalités inutiles (mais sympas)

<p align="center">
  <img src="./images/card-border-beam.webp" alt="Aperçu du faisceau lumineux autour de la zone de saisie active" width="100%" />
</p>

<p align="center">
  <img src="./images/card-sidebar-beam.webp" alt="Aperçu du faisceau lumineux des conversations actives dans la barre latérale" width="100%" />
</p>

<p align="center">
  <img src="./images/card-progress-orb.webp" alt="Aperçu de la sphère 3D de particules de progression des tâches" width="100%" />
</p>

- **Faisceau lumineux autour de la saisie active (désactivé par défaut)** : utilise un shader WebGL léger pour animer le contour de la zone de saisie pendant le travail de l'agent et arrête le rendu au repos, avec 6 palettes de couleurs et un réglage de vitesse de `0.25x - 2.0x`.
- **Faisceau animé dans la barre latérale (désactivé par défaut)** : met en évidence les conversations actives dans la barre latérale avec les styles **Balayage inférieur**, **Impulsion interne** ou **Halo externe**, passant en ambre lorsqu'une approbation est attendue.
- **Sphère 3D de progression des tâches (désactivable séparément)** : affiche une sphère 3D de particules dans la carte Progression des tâches du panneau Aperçu à droite qui évolue selon 5 états en direct (Résolution, Recherche, En cours, Rédaction et Connexion), en se mettant automatiquement en pause lorsque la fenêtre est masquée ou sans focus ; peut être désactivée indépendamment dans **Paramètres -> Stats et chat** pour ne conserver que la liste de tâches et la barre de points.

---

## Installation

> Prérequis : Antigravity installé et lancé au moins une fois. Utilise Node.js local `>= 22.13` ou bascule sur `agy-node` fourni avec Antigravity. Aucun `npm install` ni privilège administrateur requis.

### Option 1 : Installer via un agent (recommandé)

Envoyez ce prompt à Antigravity ou à un autre agent de code local :

> Veuillez installer Agy Powertools depuis https://github.com/WhiteBr1ck/agy-powertools . Lisez d'abord README_EN.md et docs/INSTALL_AGENT.md, puis exécutez l'installeur unifié fourni par le projet avec Node.js local ou le runtime fourni avec Antigravity. Conservez intacts tous les autres plugins, paramètres de compte et historiques de conversation, et ne fermez pas de force le client en cours d'exécution. Vérifiez ensuite la version installée et rappelez-moi si un redémarrage du client est nécessaire.

Voir le [Guide d'installation par agent](INSTALL_AGENT.md) pour les détails.

### Option 2 : Ligne de commande

Téléchargez et décompressez la dernière archive ZIP depuis [Releases](https://github.com/WhiteBr1ck/agy-powertools/releases) (ou clonez ce dépôt), puis exécutez :

```powershell
# Windows (PowerShell)
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

```sh
# macOS / Linux / WSL2
sh ./install.sh
```

La réinstallation conserve les paramètres enregistrés et ne ferme pas Antigravity de force. Redémarrez Antigravity une fois votre tâche terminée ; **Powertools** apparaîtra dans la barre latérale gauche. Sous macOS, ouvrir l'application d'origine relance automatiquement une fois le client avec l'option de débogage si nécessaire, ou vous pouvez créer une application de lancement direct dans `~/Applications/Antigravity (Powertools).app` depuis les Paramètres (si elle est épinglée dans le Dock, l'application signée d'origine s'ouvre dans une icône distincte du Dock en raison de la correspondance d'identifiant de paquet macOS ; supprimez ce lanceur à tout moment depuis **Paramètres -> Système** ou en le plaçant dans la Corbeille).

### Mises à jour et désinstallation

- **Mises à jour dans l'application** : ouvrez **Powertools -> Paramètres -> À propos -> Vérifier les mises à jour** puis cliquez sur **Installer la mise à jour**. Les paquets sont vérifiés par SHA-256 et restaurés automatiquement en cas d'échec au démarrage.
- **Désinstallation** : exécutez `powershell -NoProfile -ExecutionPolicy Bypass -File .\uninstall.ps1` (Windows) ou `sh ./uninstall.sh` (macOS / Linux / WSL2). Ajoutez `--keep-settings` pour conserver les préférences. L'historique natif des conversations, les comptes et les autres plugins restent intacts.

---

## Configuration

Toutes les options s'appliquent en direct dans les 6 onglets thématiques de **Powertools -> Paramètres**, avec recherche transversale, réinitialisation par section, export/import JSON et réinitialisation complète.

<details>
<summary><strong>Afficher tous les paramètres, variables d'environnement et chemins</strong></summary>

### Général

| Paramètre | Défaut | Description |
| --- | --- | --- |
| Activer Powertools | Activé | Interrupteur principal ; met en pause les améliorations d'interface tout en conservant les paramètres enregistrés |
| Langue | Langue du système | Choisir parmi 13 langues d'interface |
| Police locale et graisse | Défauts du client | Rechercher des polices locales et définir la police et la graisse de l'interface et du code (le terminal conserve le réglage par défaut) |
| Mise en page compacte | Activé | Resserre l'interligne, l'espacement des blocs et les lignes d'outils tout en conservant la taille de police du client |
| Teinter les bulles utilisateur | Désactivé | Ajoute une teinte de fond et une bordure aux messages utilisateur avec préréglages, couleur personnalisée et intensité |
| CSS personnalisé | Désactivé | Fichier local `custom.css` rechargé à chaud ; la Bêta ajoute un gestionnaire multi-thèmes avec 4 préréglages intégrés |
| Aperçu rapide dans la barre de titre | Désactivé | Ajoute un bouton en haut à droite pour ouvrir le panneau flottant Powertools au-dessus de la conversation active |

### Animation et barre latérale

| Paramètre | Défaut | Description |
| --- | --- | --- |
| Fréquence d'images des animations (Bêta) | Suivre l'écran | Plafonne les indicateurs d'état et le rendu de la sphère 3D à 15, 24, 30, 45 ou 60 FPS sous macOS |
| Faisceau lumineux autour de la saisie active | Désactivé | Faisceau animé pendant le travail avec 6 palettes et curseur de vitesse |
| Halo de quota autour de la saisie | Désactivé | Affiche le quota restant autour de la zone de saisie avec choix de fenêtre et de teinte |
| Faisceau animé dans la barre latérale | Désactivé | Balayage ou pulsation sur les conversations actives de la barre latérale (ambre en attente d'approbation) |
| Afficher la date de création dans les titres de la barre latérale (Bêta) | Désactivé | Ajoute un préfixe discret `MM-DD` sans modifier les titres enregistrés |
| Groupe des conversations en cours dans la barre latérale | Désactivé | Épingle les conversations actives, sous-agents et éléments en attente d'approbation en haut de la barre latérale |
| Conversations par projet | `Par défaut (6)` | Contrôle le nombre de conversations visibles par projet (`Par défaut (6)`, `1-10` ou `Tout afficher`) |
| Badge non lu dans la barre des tâches | Activé | Affiche le compteur `(N)` dans le titre de la fenêtre lorsque des conversations en arrière-plan se terminent |
| Plan persistant / Garder Aperçu ouvert | Activé | Garde visible la navigation par tours et conserve l'état du panneau Aperçu d'une conversation à l'autre |
| Épingler Aperçu en fenêtre étroite | Désactivé | Garde Aperçu ancré en fenêtre étroite (aussi activable via l'épingle d'Aperçu) |
| Barre worktree et branche dans la zone de saisie (Bêta) | Désactivé | Affiche le chemin de l'espace de travail et un sélecteur de branche Git locale avec recherche au-dessus de la saisie |

### Stats et chat

| Paramètre | Défaut | Description |
| --- | --- | --- |
| Fusionner les sources d'utilisation externes | CLI activé / autres désactivés | Fusionne l'utilisation `agy` CLI ; la Bêta ajoute un interrupteur CLI indépendant, T3 Code ACP local et les modèles de pré-contrôle de sécurité |
| Base tarifaire / Unité de tokens / Devise | Standard / `K/M/B` / `USD` | Choisir tarifs standard/promo, unités compactes/chinoises et 16 devises aux taux de change en direct |
| Anneau de contexte / Vitesse et statistiques | Activé | Répartition du contexte et compteur de vitesse avec styles sémantique, discret ou icône seule |
| Indicateur de quota dans la zone de saisie | Désactivé | Affiche le quota `Auto`, `5h`, `Hebdo` ou concentrique `5h + Hebdo` à côté de l'anneau de contexte |
| Progression des tâches / Quota dans Aperçu | Activé / Désactivé | Sphère 3D (désactivable séparément), barre de progression à 20 points, liste des étapes et quotas de compte/Codex |
| Stats sous-agents / Durée des tours / Pied de réponse | Activé / Activé / Désactivé | Utilisation par sous-agent, en-têtes de durée de tour (cliquer pour les outils) et statistiques en pied de réponse |
| Mises à jour d'étape / Recherche et lecture parallèles | Désactivé / Désactivé | Brefs points d'avancement repliés à la fin ; recommandation optionnelle de grouper les lectures de fichiers |
| Déplier automatiquement les blocs de réflexion (Bêta) | Désactivé | Garde dépliés les blocs de réflexion de la conversation principale tout en respectant le repli manuel |
| Replier automatiquement les cartes d'outils MCP (Bêta) | Désactivé | Replie les cartes d'outils MCP terminées (ou par défaut) sans masquer les cartes actives, en attente ou en échec |
| Recherche plein texte dans le sélecteur natif | Activé | Recherche dans les corps de messages, blocs de code et commandes de terminal au sein de la recherche native |
| Branchement / Édition / Export / Menu fichiers | Activé | Branchement de session, édition sur place, export Markdown, **Ouvrir avec >** et reconnaissance de commandes `ssh` collées |
| Joindre automatiquement les longs textes collés | Désactivé | Convertit le texte brut au-delà du seuil (`1K-8K` caractères) en pièces jointes `.txt` privées |
| Aperçu Office (Bêta) | Désactivé | Aperçu hors ligne `.xlsx`, `.csv`, `.tsv` et `.docx` avec recherche, feuilles et plan |
| Aperçu HTML local (Bêta) | Désactivé | Ouvre les fichiers locaux `.html` / `.htm` dans le navigateur intégré via un jeton loopback aléatoire |
| Déposer des dossiers sur la barre latérale | Activé | Glisser-déposer des dossiers locaux sur la barre latérale pour créer ou ouvrir des projets |

### Comptes et proxy

| Paramètre | Défaut | Description |
| --- | --- | --- |
| Activer le changement multi-compte | Désactivé | Activation volontaire avec avis de risque ; sélecteur latéral, option masquer le quota Claude/GPT et bascule automatique |
| Proxy applicatif (sans TUN) | Désactivé | Proxy HTTP / SOCKS5 / HTTPS avec détection automatique, test de connectivité, Forcer HTTP/1.1 et raccourci direct |

### Système

| Paramètre | Défaut | Description |
| --- | --- | --- |
| Relance auto macOS / Application de lancement direct | Activé / Optionnel | Relance automatiquement une fois avec l'option de débogage au démarrage à froid, ou crée un lanceur dans `~/Applications` |
| Cible de contexte (Expérimental) | `Par défaut` | Choisir `Par défaut`, `256K`, `500K` ou `1M` (`Par défaut` laisse le comportement du client inchangé) |
| Synchronisation d'utilisation multi-appareils | Désactivé | Agrège l'utilisation via dossier partagé ou SSH (sans corps de conversation) avec export respectant la confidentialité |
| Synchronisation WebDAV (Bêta) | Désactivé | Synchronise les paramètres non sensibles, thèmes CSS, dictionnaires personnalisés et notes de compte sans envoyer d'identifiants |
| Sauvegarde et réinitialisation des paramètres | - | Exporter/importer un fichier JSON portable (hors secrets) ou rétablir les valeurs par défaut |
| Canal de mise à jour | `Stable` | Basculer entre Stable et Bêta dans À propos sans rétrogradation forcée |

### Avancé (Bêta)

| Paramètre | Défaut | Description |
| --- | --- | --- |
| Traduction de la réflexion / de l'activité | Désactivé | Traduit les blocs de réflexion et résumés d'étapes via le moteur gratuit intégré ou un modèle IA personnalisé ; la Bêta ajoute une langue cible indépendante |
| Traduire automatiquement les titres de nouvelles conversations | Désactivé | Traduit sur place les titres générés automatiquement dans une autre langue ; la Bêta ajoute un prompt personnalisé |
| Prédiction d'intention dans la zone de saisie | Désactivé | Suggestions de suite en ligne avec `Tab` lorsque la zone de saisie est vide et au repos |
| Améliorateur de prompt dans la zone de saisie (Bêta) | Désactivé | Réécriture sur place du brouillon via `Alt+Shift+E` (raccourci personnalisable) avec contexte de l'espace de travail et restauration en un clic |
| Sous-agents (Powertools) | Désactivé | Délègue des tâches sur le dépôt local via MCP à Codex local, Claude Code CLI (Bêta) ou des modèles personnalisés |
| Fournisseurs personnalisés et sélecteur de modèle | - | Configurer des fournisseurs OpenAI, OpenAI Responses, Anthropic et Gemini avec sélection unifiée multicolonne |

### Variables d'environnement et chemins

| Nom / Chemin | Description |
| --- | --- |
| `ANTIGRAVITY_USER_DATA_DIR` | Répertoire de données utilisateur Antigravity personnalisé pour profils isolés |
| `ANTIGRAVITY_CLI_DATA_DIR` | Répertoire de données `agy` CLI personnalisé (`~/.gemini/antigravity-cli` par défaut) |
| `ANTIGRAVITY_CDP_PORT_FILE` | Chemin explicite vers `DevToolsActivePort` (prend aussi en compte `AGY_BROWSER_ACTIVE_PORT_FILE`) |
| `~/.gemini/config/plugins/agy-powertools/` | Fichiers installés du plugin et scripts d'exécution |
| `~/.gemini/antigravity/plugin_data/agy-powertools/` | Paramètres enregistrés, métadonnées de compte, historique des quotas et cache tarifaire |

</details>

---

## Extensions de la communauté

Les extensions ci-dessous sont maintenues et publiées indépendamment par des auteurs de la communauté et ne sont pas incluses dans les versions officielles de Powertools. Elles fonctionnent aux côtés de Powertools via des interfaces documentées ; l'installation, la compatibilité et les signalements de problèmes relèvent du dépôt de chaque projet. Vérifiez le code tiers avant toute installation.

- **[agy-supplier-models](https://github.com/holoiallo/agy-supplier-models)** (par [`@holoiallo`](https://github.com/holoiallo), [Releases](https://github.com/holoiallo/agy-supplier-models/releases)) : réutilise les paramètres de fournisseurs personnalisés de Powertools pour exposer des modèles tiers dans le sélecteur de modèle natif pour la conversation principale et les appels d'outils.
- **[agy-colab-panel](https://github.com/cyscjl/agy-colab-panel)** (par [`@cyscjl`](https://github.com/cyscjl), [Releases](https://github.com/cyscjl/agy-colab-panel/releases)) : affiche le solde CU Google Colab et l'utilisation RAM/GPU dans Antigravity avec maintien de session et mise en file automatique.

**Créer une extension compagne** : consultez le [Guide de création d'extensions compagnes](COMPANION_PLUGINS.md). Les nouvelles extensions doivent suivre la convention de nommage de dossier et d'identifiant `agy-powertools-mods-<slug>`, s'installer côte à côte dans `~/.gemini/config/plugins/` sans modifier les fichiers de Powertools, marquer leurs racines DOM injectées avec `data-agy-ext-root` et lire en lecture seule les variables CSS de thème partagées ainsi que les métadonnées des fournisseurs. Ouvrez une pull request ajoutant votre entrée dans `plugins/registry.json` pour apparaître dans le répertoire des Paramètres.

---

## Historique des versions

### v2.20.0-beta.21.3

- **Account-Switch File-Lock & External Conflict Detector (`rt-login v1.3.0`)**: Added a real-time conflict check shield button next to the privacy toggle and automatic on-open diagnostics in both the account switcher popover and the Accounts & Quotas page. Uses Windows Restart Manager (`rstrtmgr.dll`) + non-destructive `FILE_SHARE_DELETE` handle probing (`lsof` fallback on macOS/Linux) to pinpoint locks on `app_storage.json`, `credential-user-scope`, `state.vscdb`, `accounts.json`, and `oauth_creds.json`, detects foreign `language_server` processes spawned by VS Code / Cursor / Windsurf extensions, active `agy` / `gemini` CLI writers, elevated orphan processes, and three-way vault/storage/window drift, and parses `relaunch-ack.json` failure forensics.

### v2.20.0-beta.21.2

- **2.39 Scope Hardening & Companion Upgrades**: Hardened `native-scope` against DevTools breakpoint resume interference and timeout races; strengthened `00`/`21` cross-version retirement guards; upgraded `rt-login v1.2.1` (`[...]` JSON array & batch RT import auto-recognition, privacy-mode badge retention), `custom-ui v1.2.1` (async click interception for independent popover quota filters), and `greeting v1.0.3` (clean greeting text restoration on dispose).

### v2.20.0-beta.21.1

- **Antigravity 2.39.0 Compatibility**: Restored all 36 native bindings and 4 runtime closure hooks on Antigravity `2.39.0` via CDP closure scope bridge (`lib/native-scope.mjs`) and `cloudCodeService` quota fallback.

### v2.20.0-beta.21

**Nouveautés**
- **subagents** Réveil natif automatique sans sondage intégré via la messagerie officielle d’Antigravity à la fin des sous-agents en arrière-plan, avec liaison propriétaire `PreToolUse`, regroupement de lots `external_wait_workers`, protection anti-doublon/arrêt et repli automatique (#437)
- **usage** Regroupement des sources Antigravity ACP externes sous un seul interrupteur détectant automatiquement les clients locaux (T3 Code, Orca, Zed, OpenCode, etc., plus dossiers personnalisés repliables), avec cases par source et lecture hors ligne de l’e-mail local pour l’attribution aux quotas de chaque compte Google

**Corrections et améliorations**
- **ui** Simplification de la section des sources supplémentaires en 3 interrupteurs exclusifs avec migration automatique des anciens réglages T3 Code / Orca, et suppression de l’ancienne recherche plein texte redondante désormais assurée nativement par Antigravity 2.38.0

### v2.20.0-beta.20

**Nouveautés**
- **accounts** Ajout du masquage de confidentialité des comptes (**Paramètres -> Comptes et quotas**) sur la barre latérale, le sélecteur, les bannières/notifications de bascule auto et les vues d’ensemble, ainsi qu’une détection affinée de Google AI Ultra 5x / 20x (PR #433)
- **subagents** Verrouillage par défaut du modèle et du niveau configurés des sous-agents externes avec option de dérogation dans **Paramètres -> Avancé -> Sous-agents**, et simplification des libellés `Codex CLI` et `Claude Code` dans le sélecteur (#422)
- **updates** Ajout d’un repli sans jeton sur `releases.atom` lorsque la vérification Beta atteint la limite `403 / 429` de l’API GitHub (#430)

**Corrections et améliorations**
- **perf** Allègement de `/state` avec chargement paresseux des détails d’outils par tour (PR #425) ; parcours unique des capabilities, protection du cache DB actif et auto-réparation de Boundary (PR #429) ; filtrage i18n des portails, propriétés rapides V8 sur compact decode et démontage des QuickPopover fermés (PR #423)
- **sidebar** Intégration des sous-lignes `/btw` à la conservation des éléments lus, suppression individuelle et bouton « Effacer les lus » (#442)
- **explorer** Révélation de fichiers sous Windows, macOS et Linux migrée vers le canal natif Electron `revealInFilePicker`, sans faux positifs PowerShell P/Invoke (#427)
- **macos** Correction du changement multicompte et du relancement sous macOS 15.2 arm64 via `ps -axww` BSD portable et double fork (#432)
- **ui** Correction de React Error #310 lié à `useId` après retour anticipé dans `GeminiSparkleIcon` (#436), exclusion des bannières flottantes de la zone de glissement `/onboarding` (#441), ancrage latéral renforcé pour coexister avec `antigravity-pulse` (#434) et sortie du bouton d’amélioration de prompt de l’enveloppe du bouton principal natif (PR #424)
- **conversations** Correction des paramètres positionnels RPC pour `updateConversationAnnotations` et la suppression de conversations (#440), et suppression des retraductions en boucle sur résumés provisoires (#438 / PR #439)
- **subagents** Correction de la vitesse de décodage streaming des sous-agents en excluant le temps d’outils locaux Codex (PR #428) et préservation des fins de ligne CRLF / LF dans `edit_file` API directe sous Windows (#435)

### v2.20.0-beta.19

**Nouveautés**
- **context** Ajout du réglage optionnel **Limite de contexte par session** (**Paramètres -> Système et mises à jour -> Contexte (Expérimental)**, désactivé par défaut) affichant un sélecteur `Global / 256K / 500K / 1M` dans la fenêtre du cercle de contexte, isolé par `cascadeId` sans affecter les tâches Swarm en arrière-plan (#417)
- **subagents** Ajout du protocole v1 d'adaptateur de sous-agent compagnon (`subagent-adapter.json` via NDJSON stdio) permettant aux extensions communautaires de brancher Cursor CLI, Aider, OpenCode ou d'autres agents locaux dans Sous-agents et le MCP officiel ; aucune exécution tant que l'extension n'est pas approuvée dans **Plugins pour Powertools** (voir `docs/COMPANION_PLUGINS.md`, #406)
- **usage** Ajout de la source d'utilisation Orca ACP en lecture seule (**Paramètres -> Aperçu et utilisation**, désactivée par défaut) avec décodage protobuf field-7 et correction de l'attribution des archives externes orphelines (PR #413)

**Corrections et améliorations**
- **windows** Renforcement du module de mise à jour Windows : fermeture immédiate de la fenêtre `cmd.exe`, supervision détachée résistant à `taskkill /T` sur Antigravity 2.38+, vérification de Node >= 22.13 et bascule propre sur les candidats suivants (PR #418)
- **settings** Réservation d'un emplacement fixe pour les boutons de réinitialisation de section afin d'éliminer tout décalage de mise en page lors du basculement d'options

### v2.20.0-beta.18

**Corrections**
- **overview** Correction du crash d’ordre des Hooks React (erreur `#310`, écran blanc) au démarrage à froid dans Aperçu et Utilisation par projet introduit dans `v2.20.0-beta.17` (#412, PR #410, PR #419)
- **subagents** Correction de la boucle d’éviction du cache de signatures au-delà de 400 sous-agents et de la saturation du cache Sidecar dans les longues conversations Swarm (PR #411)
- **accounts** Mise en quarantaine automatique des emplacements d’identifiants mélangés après un changement différé, rejet des conflits e-mail/JWT et libellé clarifié en **Utiliser le compte actuel** (#405)
- **progress** Nettoyage des états `running` périmés après redémarrage et marquage sur disque des tours bloquants `notify_user` terminés (#389)
- **i18n** Priorité donnée à `custom-i18n.json` sur les entrées chinoises intégrées et affinage des termes Git (`Local Checkout`, `Worktree`, `Diff`) (#409)

**Améliorations UI**
- **sidebar** Alignement de la typographie, des couleurs, des marges internes, du chevron à droite et de l’espacement sans bordure du groupe Non lus / En cours avec la barre latérale native (#416)
- **progress** Repli par défaut de la trace d’outils dans la carte de progression même sans liste de tâches, dépliable au clic (PR #415)
- **composer** Suppression des largeurs maximales fixes de la barre Git au-dessus de la saisie avec passage à un retour à la ligne natif `flex-wrap` (PR #414)
- **events** Conservation exacte des libellés de source `App`, `CLI` et `T3 Code` dans Aperçu et Événements de requête

### v2.20.0-beta.17

**Nouveautés**
- **overview** Sous-lignes dépliables de comparaison des variantes de routage dans les statistiques par modèle, avec filtrage exact dans les événements de requête (#392, PR #402)
- **composer** Bouton d'actualisation intégré pour la prédiction d'intention à côté de Tab lorsqu'une suggestion s'affiche, et bouton discret dans le coin quand le champ est vide (PR #404)
- **plugins** Ajout d'Antigravity Windows Tray au répertoire des extensions compagnes (PR #400)

**Correctifs et améliorations**
- **proxy** Correction de la panne du proxy autonome sans TUN sous Windows après la mise à jour vers Antigravity v2.38 (#399)
- **ssh** Réduction du trafic SSH élevé pendant le streaming sur les longues conversations et correction de la fenêtre de calcul des quotas distants (#398, PR #407)
- **dashboard** Réduction de la taille de transfert du tableau de bord d'utilisation et filtrage plus rapide des requêtes sur les grands historiques (#387, PR #401)
- **composer** Masquage des identifiants avant la troncature du contexte de prédiction et isolation du cache par point de terminaison et clé API (PR #404)

### v2.20.0-beta.16

**Localisation et distinction des menus**
- Traduction dans les 13 langues d'interface du sous-menu natif de branchement d'Antigravity v2.38 (`Fork in Current Folder`, `Fork in New Git Worktree` et infobulles).
- Renommage des entrées de branchement propres à Powertools dans le menu contextuel de la barre latérale et le pied de réponse en **Créer une branche (Powertools)** et **Créer un nouveau chat branché (Powertools)** pour les distinguer des entrées natives, avec mise à jour de la description dans les Paramètres pour préciser la compatibilité avec les sessions contenant des sous-agents et la numérotation automatique des titres.

**Documentation et notes de version intégrées**
- Ajout de la prise en charge des notes de version en thaï (`docs/README_TH.md`) dans **Paramètres -> À propos**, actualisation des captures d'écran réelles dans les 13 guides linguistiques et ajout d'un guide Stable vs Bêta ainsi que d'un lien vers le guide de création d'extensions compagnes.

<details>
<summary>Versions Bêta précédentes (v2.20.0-beta.1 - v2.20.0-beta.15)</summary>

- **v2.20.0-beta.15** : lanceur batch statique pour la mise à jour Windows afin de limiter les faux positifs antivirus (#382, #396) ; corrections de désinstallation Windows et d’**Ouvrir avec** (#394) ; réduction du CPU inactif de traduction de titres (#388), transferts par blocs (#387), infobulles de plan restaurées (#390), comptes à rebours rapides, masquage du quota Claude / GPT (#393) et suivi des variantes de routage en 13 langues (PR #391).
- **v2.20.0-beta.14** : Désactivation par défaut des rapports d'étape, de la recherche parallèle et des limites de contexte pour les nouvelles installations ; ajout de Claude Code CLI (PR #372), de la barre Git (PR #380), de T3 Code ACP (PR #335), des instantanés de quota hors ligne (#375), du répertoire d'extensions compagnes et de l'export Markdown (#336, PR #343, #367, #373).
- **v2.20.0-beta.13** : ajout de la phase 1 de synchronisation WebDAV pour les paramètres non sensibles, thèmes, dictionnaires et notes de compte (PR #331), sélecteur unifié multicolonne de modèle et de niveau de raisonnement, suivi optionnel des pré-contrôles de sécurité (#332), prompts personnalisés de traduction de titres (PR #329) et accueil en 13 langues (PR #333) ; adaptation à la barre latérale d'Antigravity v2.38.0 et ajout d'un bouton de récupération Sidecar (#338, #341, #351, #360).
- **v2.20.0-beta.12** : amélioration de l'isolation du processus de mise à jour à chaud sous Windows avec restauration automatique en cas d'interruption (#319) ; déplacement des sondes d'identifiants Windows hors du thread principal (#318) ; réduction du trafic SSH inactif (#324) ; ajout de badges locaux optionnels de quota Codex dans Aperçu (#316) ; mise à jour du suivi dans la barre latérale avec taille native, conservation des éléments lus et sous-lignes `/btw` (#315, #317, #321) ; ajout du préréglage CSS intégré `pixel-mascots` (#322).
- **v2.20.0-beta.11** : renforcement de la vérification du compte actif et report du changement sous macOS jusqu'à la fermeture (PR #300) ; connexion du groupe de suivi de la barre latérale aux menus contextuels natifs (PR #302) ; ajout des options image et éphémère pour les sous-agents Codex (#307) ; amélioration de la prédiction sur longues conversations (#306) et de la traduction de titres (#304).
- **v2.20.0-beta.10** : correction des incohérences de style en mode sombre dans les thèmes CSS intégrés (#298) ; alignement des vues multi-compte sur l'adresse de connexion active et ajout d'alertes de divergence (PR #296) ; ajout de la détection en lecture seule des blocages de flux et d'avis après 90 secondes de silence (#297) ; correction du rognage des fenêtres flottantes sans bordure sous Linux X11 (PR #236).
- **v2.20.0-beta.9** : ajout des repères locaux de rythme sur 7 jours pour le quota hebdomadaire (#285) ; ajout de l'export de session Markdown en un clic (#282) ; ajout de raccourcis personnalisables pour l'amélioration de prompt (#292) ; ajout des niveaux de vitesse Codex (PR #295) ; préservation du plan de conversation natif sur fenêtres étroites (#280).
- **v2.20.0-beta.8** : enrichissement des fenêtres de contexte et de vitesse de la zone de saisie avec sous-catégories repliables, percentiles TTFT et résumés de nouvelles tentatives (#264) ; ajout du filtrage croisé dans Aperçu, des liens d'exploration et de cartes de répartition côte à côte (#275).
- **v2.20.0-beta.7** : séparation de la traduction des résumés d'activité dans son propre interrupteur (#271) ; renforcement du cache de traduction et de l'affichage de l'original au survol (#266 - #270) ; amélioration du pool proxy, de la gestion des gros collages (1-32 Mio, PR #265), des écritures de cache analytique et du suivi `/btw` en arrière-plan.
- **v2.20.0-beta.6** : correction de la détection erronée de SSH distant sur les fenêtres locales dans l'aperçu Office, l'aperçu HTML et l'amélioration de prompt (PR #251) ; ajout du ciblage par groupe de quota pour la bascule automatique (#250) ; ajout d'une piste périphérique complète au halo de quota de la zone de saisie (#254).
- **v2.20.0-beta.5** : amélioration des performances de l'aperçu Office sur les grands classeurs et documents (#245) ; ajout de l'analyse incrémentale des journaux, des percentiles TTFT et d'une option de pool de quota partagé pour la synchronisation multi-appareils (#234, #237, PR #239).
- **v2.20.0-beta.4** : passage de la sélection de modèle des sous-agents à un sélecteur de raisonnement à 3 colonnes (#228) ; ajout de l'aperçu HTML local dans le navigateur intégré (#233), des courbes de taux de cache (PR #230), de la langue cible de traduction distincte (PR #221) et du plafond FPS des animations sous macOS (PR #226).
- **v2.20.0-beta.3** : conversion des fichiers locaux collés de plus de 20 Mo en mentions natives (PR #211) ; ajout du dépliage automatique des blocs de réflexion, du repli automatique des cartes d'outils MCP (#218) et des préfixes de date de création dans la barre latérale (PR #216).
- **v2.20.0-beta.2** : distinction des sources d'utilisation `App` et `CLI` (#208) ; ajout d'un repli manuel par code OAuth pour la connexion de compte (#195) ; ajout de l'améliorateur de prompt dans la zone de saisie (PR #196) et de l'aperçu Office hors ligne (#164).
- **v2.20.0-beta.1** : introduction du gestionnaire CSS personnalisé multi-thèmes avec les préréglages Default, Warm paper et Morandi mineral, des fichiers par thème et la réinitialisation de préréglage.

</details>

<details>
<summary>Versions Stables précédentes (v2.10.0 - v2.19.5)</summary>

- **v2.19.3 - v2.19.5** : ajout du thaï comme 13e langue d'interface et extension de l'affichage aux taux de change en direct à 16 devises mondiales (PR #232) ; réduction de l'interrogation des quotas en arrière-plan (#231) ; correction des installations sous PowerShell ConstrainedLanguage et de la vérification des mises à jour Windows (#210, PR #213) ; amélioration des lancements asynchrones de sous-agents et du suivi des modèles sans tarif (#182, #183).
- **v2.19.0 - v2.19.2** : ajout du changement de canal Stable/Bêta, de l'éditeur CSS personnalisé (#184), de la traduction automatique des titres (PR #175), de la répartition d'utilisation par projet, du support multi-compte Linux SSH (#170), du groupe de suivi des conversations en cours dans la barre latérale et des raccourcis de lancement direct sous Windows (#168).
- **v2.18.0** : lancement des sous-agents externes (Powertools) déléguant les tâches sur dépôt local via MCP à OpenAI Codex local ou des fournisseurs personnalisés avec panneau ancré et espace de travail complet.
- **v2.17.0 - v2.17.3** : ajout de la traduction de la réflexion, de la prédiction d'intention dans la zone de saisie, des fournisseurs personnalisés sur 4 protocoles, de la synchronisation multi-appareils, de la détection automatique de proxy local, des pièces jointes `.txt` pour longs collages, de l'indicateur de quota double anneau, de la sphère de progression 3D et du comptage des compactages.
- **v2.15.0 - v2.16.14** : réorganisation des Paramètres en onglets consultables par recherche ; fusion de l'utilisation `agy` CLI ; ajout des faisceaux de bordure pour la zone de saisie et la barre latérale, de l'aperçu rapide dans la barre de titre, de la recherche plein texte dans le sélecteur natif, d'**Ouvrir avec >** dynamique et de 9 langues d'interface supplémentaires.
- **v2.10.0 - v2.14.3** : ajout de la compatibilité Antigravity 2.32 - 2.35, du changement multi-compte, du proxy sans TUN, des statistiques SSH distantes, du support WSL2, des mises à jour vérifiées dans l'application, du branchement de session et de l'édition de messages sur place.

</details>

---

## Licence et liens

- **Licence** : [Licence MIT](../LICENSE)
- **Problèmes** : [GitHub Issues](https://github.com/WhiteBr1ck/agy-powertools/issues) (indiquez votre système d'exploitation, la version d'Antigravity et la version du plugin)
- **Communauté** : [LINUX DO](https://linux.do/)
