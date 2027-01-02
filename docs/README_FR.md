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
    <img src="https://img.shields.io/badge/Antigravity-2.33--2.43%2B-0f172a" height="20" alt="Antigravity 2.33-2.43+" />
    <img src="https://img.shields.io/badge/Node.js-%3E%3D22.13-339933" height="20" alt="Node.js >= 22.13" />
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20WSL2-475569" height="20" alt="Plateforme" />
  </p>
  <!-- plugin-badges:end -->
  <p><a href="../README.md">简体中文</a> | <a href="README_ZH_TW.md">繁體中文</a> | <a href="../README_EN.md">English</a> | <strong>Français</strong> | <a href="README_JA.md">日本語</a> | <a href="README_KO.md">한국어</a> | <a href="README_DE.md">Deutsch</a> | <a href="README_ES.md">Español</a> | <a href="README_RU.md">Русский</a> | <a href="README_VI.md">Tiếng Việt</a> | <a href="README_PT_BR.md">Português (BR)</a> | <a href="README_TR.md">Türkçe</a> | <a href="README_TH.md">ไทย</a> | <a href="README_AR.md">العربية</a></p>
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
| Branche de version | `v2.20.x` | `v2.21.0-beta.x` |
| Canal par défaut | Actif lors d'une nouvelle installation | Activation volontaire dans les Paramètres |
| Rythme de publication | Plus régulier, centré sur les correctifs vérifiés et la compatibilité client | Plus fréquent, introduisant de nouvelles fonctions en cours de stabilisation |
| Recommandé pour | Le travail quotidien où un comportement prévisible prime | Tester les prochaines fonctionnalités et partager des retours |

### Comment changer de canal

1. Ouvrez **Powertools -> Paramètres** et descendez jusqu'à la section **À propos** en bas de n'importe quel onglet de paramètres (par exemple **Système** ou **Comptes et proxy**).
2. Réglez **Canal de mise à jour** sur **Bêta** ou **Stable**, puis cliquez sur **Vérifier les mises à jour** pour installer.
3. Revenir de Bêta à Stable **n'impose aucune rétrogradation**. Le plugin reste sur votre version actuelle jusqu'à la publication d'une version Stable plus récente. Le changement de canal conserve vos paramètres, comptes enregistrés et historique d'utilisation local.

### Nouveautés de v2.21 Bêta

- La **bibliothèque de prompts** est activée par défaut. Insérez un prompt depuis le menu `+` de la zone de saisie ou enregistrez le texte sélectionné par un clic droit.
- **Tri des projets et aperçu du faisceau** : tri naturel des projets de la barre latérale avec inversion croissant/décroissant en un clic et classement automatique, plus un aperçu en direct du faisceau de bordure dans les réglages.
- **Extensions des sous-agents externes** : isolation optionnelle dans un Git worktree dédié avec diff, fusion et nettoyage, prise en charge des images locales et des dossiers de compétences en lecture seule pour les travailleurs API directs, et arrêt à la demande.

### Nouveautés de v2.20.0 Stable

Les fonctionnalités suivantes issues de `v2.20.0-beta.x` sont désormais intégrées à `v2.20.0` Stable (les prochaines nouveautés expérimentales arriveront d’abord sur `v2.21.0-beta.x`) :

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

Au premier démarrage après une mise à jour, Powertools transfère le cache d’utilisation des sources activées vers `db-events-cache.sqlite` et `usage-history-cache.sqlite`. Après chaque transfert réussi, le fichier JSON d’origine est conservé avec le suffixe `*.json.migrated.bak` pour les systèmes sans SQLite. En cas d’interruption ou si le dossier est en lecture seule, Powertools réessaie au prochain démarrage ou à la prochaine actualisation. Les bases de données des conversations restent intactes.

**Si Antigravity ne peut pas se connecter au premier démarrage et que Powertools n’apparaît pas** (sans TUN ni proxy système) : Antigravity désactive les plugins hors ligne. Sous Windows, quittez complètement Antigravity, exécutez cette commande dans PowerShell avec votre port, puis activez le proxy intégré dans les réglages de compte et de réseau de Powertools.

```powershell
$env:HTTP_PROXY = $env:HTTPS_PROXY = 'http://127.0.0.1:7890'
Start-Process "$env:LOCALAPPDATA\Programs\antigravity\Antigravity.exe" -ArgumentList '--proxy-server=http://127.0.0.1:7890'
```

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
| Unité de tokens / Devise | `K/M/B` / `USD` | Estimations selon les tarifs publics standard de l’API, unités abrégées ou chinoises et 16 devises avec des taux de change actualisés |
| Bibliothèque de prompts | Activée | Choisissez « Insérer un prompt » dans le menu `+` de la zone de saisie. Faites un clic droit sur le texte sélectionné et choisissez « Enregistrer comme prompt » |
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
- **[agy-powertools-mods-windows-tray](https://github.com/Arcueid77/agy-powertools-mods-windows-tray)** (par [`@Arcueid77`](https://github.com/Arcueid77), [Releases](https://github.com/Arcueid77/agy-powertools-mods-windows-tray/releases)) : utilitaire optionnel de zone de notification Windows x64 qui masque les fenêtres Antigravity réduites et les restaure à la demande.
- **[agy-powertools-mods-agent-commander](https://github.com/buguoshixc/agent-commander)** (par [`@buguoshixc`](https://github.com/buguoshixc), [Releases](https://github.com/buguoshixc/agent-commander/releases)) : relie les agents de code ACP/CLI locaux (DSH, Qoder Desktop/CLI, OpenCode, Gemini CLI) aux sous-agents Powertools et au MCP officiel.

**Créer une extension compagne** : consultez le [Guide de création d'extensions compagnes](COMPANION_PLUGINS.md).

---

## Historique des versions

### v2.21.0-beta.38

**Corrections**
- **ai** Correction de la prédiction d’intention et de l’amélioration de prompt qui ne renvoyaient rien lorsque le service d’IA n’accepte que le streaming, ou avec certains modèles qui réfléchissent d’abord (#952, PR #953)
- **privacy** Correction des cookies et de certains jetons de connexion qui n’étaient pas masqués dans les requêtes collées avant l’envoi au service d’IA (#955, PR #956)

### v2.21.0-beta.37

**Nouveautés**
- **accounts** Le changement automatique de compte peut désormais se faire sans attendre la fin des tâches. Désactivé par défaut. Une fois activé, il a lieu dès que le quota atteint la limite, et les conversations et sous-agents en cours sont interrompus (#951)

**Corrections**
- **quota** Correction de l’estimation du quota à 100 % qui restait sur - après une utilisation intensive au tout début d’un cycle (PR #942)
- **subagents** Correction du nombre de sous-tâches trop bas dans la barre latérale lorsque des membres Swarm attendent des tâches en arrière-plan (PR #948)
- **subagents** Correction du panneau de sous-agent Codex qui affichait deux fois le même texte après un appel d’outil (#945, PR #946)
- **sidebar** Correction des conversations consultées via Remote Control sur le web qui disparaissaient du groupe de la barre latérale ou restaient non lues (PR #949)
- **requests** Correction du tableau des requêtes qui imposait un défilement horizontal dans les fenêtres étroites (#950)
- **files** Correction des aperçus CSV qui plaçaient la suite du fichier dans une seule cellule lorsqu’une cellule contient un guillemet (PR #944)

### v2.21.0-beta.36

**Nouveautés**
- **accounts** Le changement automatique de compte propose un seuil pour changer plus tôt, entre 2 % et 20 % restants. Par défaut, il attend toujours l’épuisement du quota. Avec un seuil, le quota réel est vérifié à la fin d’une conversation
- **plugins** Ajout au répertoire des plugins compagnons de Mobile Web (utiliser Antigravity sur l’ordinateur depuis le navigateur du téléphone) et de ZMemory (mémoire de projet en Markdown) (PR #863, PR #931)

**Corrections**
- **ssh** Correction de la vue d’ensemble et des requêtes qui chargeaient sans fin ou expiraient avec une connexion SSH lente et un long historique (PR #941)
- **context** Correction des catégories de contexte manquantes et d’une vitesse parfois figée sur une ancienne requête pour les conversations d’un autre ordinateur (#936)
- **sidebar** Correction de la carte d’origine d’Antigravity brièvement visible derrière la carte de survol de la barre latérale (#938)
- **requests** Correction des textes qui se chevauchaient dans le tableau des requêtes dans certaines langues (#939, PR #940)
- **files** Correction des aperçus CSV qui séparaient mal les colonnes lorsqu’une cellule contient des retours à la ligne (PR #935)

<details>
<summary>v2.21.0-beta.35 / v2.20.0</summary>

### v2.21.0-beta.35

**Nouveautés**
- **ai** L’amélioration des prompts fonctionne aussi lors de la modification d’un message envoyé ou pendant qu’une conversation est en cours. Si vous changez de conversation pendant la réécriture, le résultat est inséré à votre retour
- **subagents** Vous pouvez envoyer des consignes à un sous-agent Codex pendant son exécution, sans attendre la fin (PR #916)
- **conversation** Le dépliage automatique des blocs de réflexion et le repli des cartes d’outils MCP s’appliquent aussi aux volets de sous-agent et de question annexe (PR #917)
- **quota** Les réinitialisations de quota affichent à la fois un compte à rebours et l’heure exacte (PR #920)
- **sidebar** Dans le groupe des conversations en cours de la barre latérale, les conversations lues passent sous celles en cours (#933)
- **plugins** Ajout de Family Usage au répertoire des plugins compagnons. Il regroupe l’utilisation des appareils d’un groupe familial (PR #925)

**Corrections**
- **accounts** Correction du changement automatique de compte qui ne faisait rien à la fin du compte à rebours, sans explication, si d’autres conversations étaient en cours. L’attente est désormais indiquée et le changement a lieu ensuite
- **accounts** Le changement automatique tient compte du quota de 5 heures, du quota hebdomadaire et du forfait, au lieu de choisir un compte presque épuisé pour la semaine parce que son quota de 5 heures est un peu plus élevé
- **pricing** Les coûts des conversations et de la vue d’ensemble utilisent les prix définis dans la page Tarifs. Carbon est compté par défaut à 3 fois le prix officiel de l’API, ce que vous pouvez modifier
- **subagents** Correction du volet de sous-agent ancré à droite qui disparaissait après un changement de conversation (#919, PR #926)
- **overview** Correction des cartes de progression et de quota parfois affichées au-dessus des sections d’Antigravity (PR #921)
- **quota** Correction de l’heure de réinitialisation masquée lorsqu’un quota revient à 100 % en cours de cycle (PR #920)
- **composer** Correction des noms longs de sous-agent coupés sans points de suspension près de la zone de saisie (PR #913)
- **files** Correction de la fenêtre de l’éditeur parfois masquée à l’ouverture d’un fichier dans VS Code ou un autre éditeur sous Windows (#927, PR #932)
- **wsl** Correction de l’ouverture du dossier contenant un fichier, qui ouvrait toujours Documents sous WSL (#929)
- **macos** Correction des redémarrages automatiques qui fermaient parfois une fenêtre venant d’être ouverte sous macOS et Linux (#934)

### v2.21.0-beta.34

**Nouveautés**
- **ai** L’amélioration des prompts peut adapter l’ordre et la formulation au modèle sélectionné. Désactivé par défaut (PR #904)
- **ai** Davantage de formats de clés sont masqués dans les contenus envoyés aux services d’IA (PR #905)

**Corrections**
- **update** Correction des mises à jour intégrées sous Windows qui échouaient et revenaient à l’ancienne version lorsqu’un autre programme utilise le dossier du plugin. Si la mise à jour vers cette version échoue encore, installez-la une fois manuellement (#910)
- **accounts** Correction du compte qui pouvait ne pas changer automatiquement lorsque le message de quota épuisé n’est pas en anglais
- **subagents** Correction de la longueur de contexte trop faible affichée pour Kimi K3, GLM-5.4, MiniMax M4 et Qwen4, qui pouvait aussi provoquer une compression trop précoce (#912)
- **subagents** Correction des modèles de sous-agents d’un plugin compagnon qui ne se chargeaient pas lorsque celui-ci démarre lentement (#909)

### v2.21.0-beta.33

**Nouveautés**
- **composer** Le collage de plusieurs fichiers les joint tous, et plus seulement le premier. Au-delà de 5 pièces jointes, les autres fichiers locaux sont insérés comme références (PR #899)
- **composer** Les dossiers peuvent être collés dans la zone de saisie et sont insérés comme références de dossier (PR #899)

**Corrections**
- **quota** Correction de la date et de l’ordre erronés du cycle précédent dans le graphique d’évolution du quota après une réinitialisation anticipée

### v2.21.0-beta.32

**Nouveautés**
- **plugins** Ajout de Token Stats, qui détaille l’utilisation des tokens, à la liste des plugins compagnons (PR #895)
- **pricing** Les coûts très faibles s’affichent comme `< $0.0001` au lieu de zéro (PR #893)

**Corrections**
- **overview** Correction d’une zone invisible mais cliquable qui restait à droite après avoir replié l’aperçu épinglé avec le raccourci ou le bouton (PR #889)
- **overview** Correction des cartes qui changeaient sans cesse de position avec un plugin compagnon ajoutant aussi des cartes à l’aperçu (PR #887)
- **quota** Correction de l’utilisation antérieure à une réinitialisation du quota, parfois encore comptée dans la semaine en cours (PR #898)
- **quota** Correction de l’estimation du quota hebdomadaire qui pouvait rester à `-` après une utilisation sur un autre appareil (#896)
- **wsl** Correction du contexte et de la vitesse qui disparaissaient à répétition dans la fenêtre Windows lorsqu’un autre ordinateur se connecte à WSL en SSH, ou lorsque la version Linux d’Antigravity s’exécute dans WSL (#897)
- **files** La raison est indiquée lorsqu’un fichier Office situé hors du dossier du projet actuel ne peut pas être prévisualisé (#829)
- **perf** L’aperçu rapide de la barre de titre ne s’actualise plus lorsque la fenêtre est masquée (PR #892)

### v2.21.0-beta.31

**Nouveautés**
- **subagents** Le panneau des sous-agents affiche en direct la réflexion, les réponses et les actions en cours de Claude Code et Codex (PR #875)
- **subagents** Vous pouvez envoyer des consignes à un sous-agent Claude Code pendant son exécution. Pour ceux qui ne le permettent pas, comme Codex, « Mettre en file » envoie le message à la fin de la tâche en cours (PR #877)
- **providers** Les fournisseurs Magpie importés en un clic synchronisent leur liste de modèles, et les fournisseurs locaux déjà configurés peuvent être mis à jour en un clic. Ceux dont les modèles ont été choisis à la main ne sont pas modifiés automatiquement (#867, PR #868)

**Corrections**
- **subagents** Correction des sous-agents terminés qui restaient en attente, voire expiraient en perdant le résultat, parce qu'un programme qu'ils avaient lancé tournait encore
- **sidebar** Correction du nombre de conversations affichées par projet dans la barre latérale, dont la modification restait sans effet avec Antigravity 2.43 et versions ultérieures (PR #880)
- **subagents** Correction du texte non envoyé qui apparaissait dans une autre session après un changement de session de sous-agent (PR #875)

### v2.21.0-beta.30

**Nouveautés**
- **subagents** Les détails du contexte indiquent le seuil de compactage automatique et le nombre de compactages effectués (PR #873)
- **subagents** Un sous-agent de fournisseur personnalisé qui répète la même action sans nouveau résultat reçoit d'abord un rappel, puis s'arrête si rien ne change
- **subagents** Ajout du réglage « Limite de temps par étape », qui arrête un sous-agent de fournisseur personnalisé lorsqu'une étape dure trop longtemps ; sans limite par défaut

**Corrections**
- **startup** Démarrage du plugin plus court et moins de fonctions non chargées sur les ordinateurs moins puissants (#858, PR #883)
- **sidebar** Correction de l'interface entière en erreur avec un plugin compagnon qui modifie aussi la barre latérale (#872, PR #878)
- **subagents** Correction des modèles Claude Code à contexte 1M affichés comme 200k (PR #873)
- **subagents** Correction des sous-agents de plugins compagnons qui n'affichaient pas une question en attente de réponse et utilisaient un délai d'attente incorrect (PR #873)
- **quota** Correction des estimations de quota qui pouvaient rester très surévaluées après le début d'un nouveau cycle ou une restauration en cours de cycle (#885)
- **updates** Correction du téléchargement des mises à jour via un proxy avec certaines versions de Node.js. Si la mise à jour vers cette version échoue encore, désactivez le proxy et réessayez, ou installez-la manuellement (#886)
- **proxy** Correction de la connexion via un proxy aux adresses HTTPS saisies sous forme d'adresse IP (#874, PR #876)
- **subagents** Correction des sous-agents Codex qui affichaient l'utilisation totale d'une exécution comme occupation du contexte, parfois à 100 % (#871)

### v2.21.0-beta.29

**Nouveautés**
- **language** Quand Antigravity utilise déjà la même langue, sa propre traduction est conservée et le plugin complète seulement les textes manquants (#859)
- **subagents** La longueur de contexte de chaque modèle de fournisseur personnalisé peut être définie pour les sous-agents externes
- **files** Maintenez Option / Alt et cliquez sur un fichier pour l'ouvrir avec l'application par défaut (PR #869)
- **mods** La page des plugins compagnons peut vérifier les mises à jour des plugins sélectionnés installés. Les nouvelles versions sont signalées, jamais installées automatiquement (#856, PR #866)
- **remote-control** Ajout d'une option pour l'utilisation des conversations d'autres appareils, à désactiver si elles se chargent lentement ; activée par défaut (#845)

**Corrections**
- **quota** Correction des estimations de quota très surévaluées ou affichées `-` après une restauration du quota en cours de cycle, comme la réinitialisation de Noël (#862, #865)
- **quota** Correction des estimations trop élevées lorsque le quota est débité avec quelques minutes de retard, ce qui était pris pour l'utilisation d'un autre appareil (#857)
- **compatibility** Correction du plugin absent et d'une fausse incompatibilité signalée au démarrage sur les ordinateurs moins puissants (#858)
- **fonts** Correction d'un blocage possible en faisant glisser la barre de défilement de la liste des polices (#838)
- **remote-control** Réduction des blocages lors du chargement d'anciens messages dans les conversations d'autres appareils (#845)
- **progress** Correction d'une ancienne liste de tâches inachevée qui restait affichée après la fin des échanges suivants (#864)
- **sync** Réduction du trafic vers le dossier de synchronisation ; les historiques volumineux sont synchronisés moins souvent (#850)

### v2.21.0-beta.28

**Nouveautés**
- **quota** La courbe de consommation hebdomadaire conserve désormais toute la semaine, affiche une échelle et des dates, et indique le quota restant à chaque point au survol (#854, PR #855)

**Corrections**
- **fonts** Correction du blocage de l'application à l'ouverture de la liste des polices lorsque de nombreuses polices sont installées (#838, PR #848)
- **remote-control** Correction des conversations d'autres appareils qui restaient en chargement et des anciens messages qui échouaient souvent à se charger (#845, PR #849)

### v2.21.0-beta.27

**Nouveautés**
- **sidebar** Ajout d'un sélecteur d'appareil dans la barre latérale pour filtrer par appareil les projets, les conversations, les éléments épinglés et en cours ; désactivé par défaut (#805, PR #846)
- **quota** Chaque instantané local hors ligne des quotas peut être supprimé séparément. Seul l'enregistrement local est effacé et il réapparaît après une nouvelle connexion à ce compte (#842)
- **subagents** Ajout de l'option « Toujours utiliser l’autorisation ci-dessus », qui maintient les sous-agents sur l'autorisation choisie dans les paramètres sans que la conversation principale puisse la réduire ; désactivée par défaut (#836)

### v2.21.0-beta.26

**Corrections**
- **accounts** Correction du changement automatique de compte qui ne se déclenchait pas lorsque le quota était épuisé mais qu'un faible reste s'affichait encore. Les comptes candidats sont désormais trouvés pour Orchestrator (Neon / Carbon) et les modèles de fournisseurs personnalisés, et les comptes sans le modèle actuel sont ignorés (#833)
- **auto-allow** Correction de l'autorisation automatique des demandes de permission, inactive lorsque Antigravity utilise sa propre interface dans une autre langue que l'anglais (#840)
- **providers** Correction du rejet des requêtes CommandCode dû à l'absence d'identifiant de session (#839)
- **updates** Report des mises à jour automatiques tant que des sous-agents externes sont en cours, afin de ne plus interrompre leur travail (PR #844)
- **install** Correction de l'échec des installations et mises à jour lorsque `.gemini` se trouve sur un disque exFAT (#843)
- **git** Correction de l'affichage et du changement de branche dans la zone de saisie lorsqu'une branche porte le même nom qu'une étiquette (PR #834)

### v2.21.0-beta.25

**Corrections**
- **prompt-enhance** L'amélioration du prompt ne supprime plus les références `@fichier` ni les commandes slash. Une question reste une question et ne devient plus une demande de modification du code
- **overview** Correction de la disparition du panneau Vue d'ensemble après le déplacement de la fenêtre entre des écrans de mise à l'échelle différente (PR #832)
- **proxy** Correction des proxys avec mot de passe seul, qui perdaient leur mot de passe et ne se connectaient plus après un redémarrage depuis l'application (PR #827)
- **subagents** Correction du réveil de la conversation d'origine alors qu'une autre conversation avait pris le relais de l'attente d'un sous-agent externe (#828)
- **drafts** Correction d'un faux avertissement d'envoi non confirmé après l'envoi de messages contenant des listes, des titres ou des citations (PR #831)

### v2.21.0-beta.24

**Nouveautés**
- **intent** La prédiction d'intention est disponible dans la zone de saisie des questions annexes (`/btw`). Elle suit le réglage de prédiction d'intention existant, et `Tab` accepte la suggestion (#793, PR #811)
- **docs** Ajout d'un guide en arabe (#566, PR #809)

**Corrections**
- **translate** Correction de la retraduction complète des blocs de réflexion une fois la réflexion terminée. Les paragraphes déjà traduits sont conservés et seuls les manquants sont traduits (#822)
- **remote-control** Correction de l'absence du contexte, de la vitesse et de l'utilisation dans les longues conversations Remote Control. Ils peuvent encore manquer dans les conversations extrêmement longues (PR #810)
- **quota** Correction des enregistrements de quota hebdomadaire de comptes différents qui s'influençaient lorsque le mode multicompte est désactivé et que l'e-mail du compte est indisponible (#814)

### v2.21.0-beta.23

**Corrections**
- **compat** Prise en charge de la nouvelle structure des lignes de paramètres dans Antigravity 2.43.0, corrigeant le blocage de compatibilité qui empêchait le chargement du plugin après la mise à jour (#817, #819, PR #812)
- **i18n** Compatibilité avec l'interface multilingue officielle d'Antigravity 2.42+ / 2.43.0 pour le style des groupes de la barre latérale, le menu contextuel, la copie de la réponse finale seule, l'état en direct et les libellés de durée en turc (PR #821)
- **subagents** Correction de la validation des chemins relatifs d'images sous macOS lorsque l'espace de travail se trouve dans un répertoire lié par lien symbolique

### v2.21.0-beta.22

**Nouveautés**
- **subagents** Prise en charge des images jointes sur tous les moteurs de sous-agents externes (Native Codex, Claude Code, fournisseurs IA personnalisés compatibles vision et adaptateurs compagnons déclarant le support d'images) avec détection automatique et messages de secours clairs
- **subagents** Ajout de la sélection d'images, du collage de captures d'écran et du glisser-déposer dans le tiroir et le panneau plein écran des sous-agents (jusqu'à 4 images de 5 Mo chacune), avec miniatures dans l'historique et aperçu agrandi au clic

### v2.21.0-beta.21

**Corrections**
- **overview** Stabilisation de la fenêtre hebdomadaire active lors de l'actualisation du quota afin d'éviter le clignotement entre l'usage du jour et celui de la semaine sur la vue d'ensemble
- **quota** Réparation automatique des enregistrements hebdomadaires verrouillés en milieu de cycle par d'anciens pics brefs à 100 %, restaurant les totaux de la semaine sans perdre l'historique de consommation

### v2.21.0-beta.20

**Nouveautés**
- **cloud-sync** Ajout d'un backend de stockage objet compatible S3 (Cloudflare R2, AWS S3, MinIO, Backblaze B2) dans la synchronisation cloud avec sélecteur WebDAV/S3 dans les réglages et clés stockées dans le trousseau système (#383, PR #787, PR #788)
- **providers** Prise en charge des en-têtes HTTP personnalisés par fournisseur IA (`Name: value` par ligne ou objet JSON) pour la découverte de modèles, les tests, la traduction, la prédiction, l'amélioration de prompt et les sous-agents, avec suppression inter-origines et masquage dans les erreurs (PR #798)
- **plugins** Ajout de Project Style (dégradés, icônes et badges par projet, PR #791) et Command Hang Guard (borne le délai de notification des commandes en arrière-plan, PR #808) au répertoire des extensions communautaires

**Corrections**
- **settings** Regroupement de la langue cible et du moteur de traduction en haut de la section Traduction, suppression des menus en double et masquage du tiroir vide hors moteur IA (#807)
- **quota** Correction du calcul du début de cycle hebdomadaire lors de légères dérives de réinitialisation, de brefs pics à 100 % ou d'inactivité après réinitialisation
- **sidebar** Suppression des états actifs résiduels des conversations terminées et des sous-agents inactifs afin d'éviter le blocage des indicateurs latéraux (PR #792)
- **sidebar** Nouvelle tentative d'application de la limite de conversations par projet lorsque la barre latérale se monte tardivement au démarrage (#800, PR #804)
- **drafts** Exclusion des menus de commandes slash et des commandes slash simples du suivi d'envoi temporaire pour éviter les faux avertissements de brouillon non envoyé (#797, PR #803)
- **providers** Augmentation de la limite des clés API personnalisées de 512 à 8192 caractères et avertissement lors de l'ignorance d'entrées invalides (#801, PR #802)
- **intent** Augmentation du budget de jetons de sortie des modèles de raisonnement Gemini pour éviter les suggestions d'intention vides (#795, PR #796)
- **companion** Actualisation automatique des quotas des adaptateurs compagnons après changement de réglages, retour du focus ou fin d'exécution d'un worker (PR #790)
- **macos** Détection des applications Antigravity renommées ou reconditionnées via leur identifiant d'application et non uniquement par nom de fichier (PR #786)

### v2.21.0-beta.19

**Corrections**
- **codex** Correction de l’affichage `(+0 -0)` lors des modifications de fichiers par le sous-agent Codex en récupérant les vraies lignes ajoutées/supprimées et le diff depuis les journaux locaux, avec affichage du type d’opération en l’absence de comptage

### v2.21.0-beta.18

**Nouveautés**
- **remote-control** Ajout en direct de l’anneau de contexte, de la vitesse, du TTFT, des détails de tour, de la progression et des statistiques de sous-agents pour les sessions Remote Control (`rc~`) sans configuration SSH (#777)
- **subagents** Affichage en ligne des sous-agents externes actifs ou en attente de réponse dans la barre supérieure du compositeur avec accès direct à la sortie en direct et maintien du faisceau lumineux (#772, #778)
- **context** Ajout du palier 400K dans le réglage Objectif de contexte et le sélecteur par conversation (#780)

**Corrections**
- **remote-control** Correction des effets lumineux, aperçus au survol, préchargements, branches et brouillons interrompus sur les identifiants Remote Control (`rc~`) contenant des tildes (PR #776)
- **sidebar** Réduction de la charge de rendu et mise en cache de l’état du moniteur latéral pour baisser l’utilisation CPU et GPU (#785)
- **install** Prise en charge de l’installation et de la mise à jour sous Windows lorsque le dossier profil utilisateur est une jonction vers un dossier réel non ASCII (#779)
- **wsl** Correction de la détection du port de débogage sous WSL2 lorsque le nom d’utilisateur Windows contient des caractères non ASCII (PR #781)
- **i18n** Correction des traductions statiques de « Message from parent agent » dans les 13 langues (#784)

### v2.21.0-beta.17

**Nouveautés**
- **subagents** Ajout d'options désactivées par défaut pour ouvrir tous les modèles activés du menu aux sous-agents natifs et workflows, et personnaliser les paliers `flash_lite`, `flash` et `pro` avec votre quota Antigravity intégré

**Corrections**
- **models** Fusion des noms de modèles anciens « Gemini 4 X » et actuels « Gemini X » en une seule entrée dans Aperçu, Requêtes, Tarifs et les filtres (#771, PR #775)

### v2.21.0-beta.16

**Nouveautés**
- **layout** Centrage automatique de la conversation et de la zone de saisie dans l'espace restant lorsque le panneau Aperçu s'ouvre dans une fenêtre large (activé par défaut, désactivable dans les paramètres) (PR #760)
- **sidebar** Ajout d'une boîte de dialogue de confirmation avant l'archivage d'une conversation ou d'un projet (désactivée par défaut, focus par défaut sur Annuler) (PR #768)
- **motion** Activation du réglage de limite de fréquence d'images d'animation sur Windows et Linux (0 par défaut suit le taux de rafraîchissement) (PR #766)
- **plugins** Ajout de Delete Guard (protection à deux niveaux contre la suppression en mode Turbo, actuellement Windows x64) au catalogue d'extensions compagnon (PR #773)

**Corrections**
- **pricing** Amélioration de l'analyse de la page tarifaire Google AI Studio en filtrant les modèles hors chat et les tarifs de stockage en ligne (PR #765)
- **webdav** Correction de l'enregistrement du mot de passe WebDAV sous WSL afin d'utiliser le Gestionnaire d'informations d'identification Windows (#767, PR #769)

### v2.21.0-beta.15

**Corrections**
- **pricing** Prise en charge des noms Gemini sans « 4 » dans Antigravity 2.42.0 et ajout du tarif de référence Gemini Helium ainsi que du multiplicateur de quota 3x Carbon, corrigeant les coûts vides et le calcul de budget bloqué (#763, PR #762)
- **routing** Reconnaissance des noms Gemini sans « 4 » avec leurs modèles de réponse correspondants pour supprimer les faux avis de modèle croisé (#761, PR #762)
- **accounts** Application de la même correspondance aux vérifications de compatibilité des comptes et de niveau gratuit (PR #762)
- **hooks** Désactivation automatique du crochet de réveil lorsque les sous-agents externes sont désactivés pour éviter les lancements Node inutiles sur les appels MCP (#757)
- **i18n** Compatibilité avec les libellés officiels multilingues d'Antigravity 2.42.0 pour la durée de travail et le masquage du sous-titre local dans la barre latérale

### v2.21.0-beta.14

**Nouveautés**
- **sidebar** Affichage des badges d'état des sous-agents externes en arrière-plan sur les discussions de la barre latérale, dans le groupe En cours et dans les cartes au survol (#627, PR #746)
- **sidebar** Ajout d'une option (désactivée par défaut) pour masquer le suffixe « This computer » sur les projets et discussions locaux dans la barre latérale gauche (PR #755)
- **quota** Ajout d'un panneau de quota en lecture seule dans la barre latérale sans activer le multi-compte, déblocage des sélecteurs de modèles vides et détection en un clic des fournisseurs IA locaux (PR #738)
- **webdav** Synchronisation multi-appareils des archives d'utilisation et cycles de quota via WebDAV, synchronisation automatique au démarrage ou quotidienne, limite de rétention des instantanés et confirmation de suppression en ligne (PR #719)
- **subagents** Extension optionnelle des adaptateurs compagnons avec guidage en direct, questions bidirectionnelles, nettoyage de sessions externes et pilules de quota dans l'Aperçu ; regroupement des pensées en flux et des appels d'outils dans des blocs repliables du tiroir (PR #718, PR #742, PR #749)
- **ai** Amélioration de la prédiction d'intention avec filtrage multi-candidats et déduplication des actualisations (PR #745)
- **i18n** Traduction en 13 langues des nouveaux textes d'Antigravity 2.42.0 et des boutons de revue de commandes (#739, #748, PR #750)
- **plugins** Ajout de Auto Skill au répertoire communautaire et remplacement de Pi (retiré) par Agent Direct (PR #727, PR #744)

**Corrections**
- **linux** Prise en charge du renommage en `antigravity-app` sur Linux dans Antigravity 2.42.0 (#747, PR #754)
- **pricing** Prise en charge du nouveau tableau officiel des tarifs Google AI Studio (#715, PR #717)
- **ssh** Évite la connexion au débogage de bureau en mode SSH distant et les faux messages de mise à jour en cours lors de l'enregistrement des paramètres (PR #753)
- **subagents** Correction des blocages et résultats obsolètes des sous-agents externes lors d'erreurs de lancement, de courses de réveil, de caches remplacés, de lignes trop longues et de verrous worktree périmés (#721, #722, #723, #726, PR #729, PR #731, PR #732, PR #733, PR #756)
- **ai** Augmentation de la limite de sortie de l'amélioration de prompt et rejet des réponses en flux tronquées pour protéger le cache de traduction (#725, PR #720, PR #735)
- **proxy** Maintien de la gestion des erreurs après la négociation sécurisée, revérification de l'annulation et validation de la longueur d'authentification SOCKS5 (#724, PR #734)
- **preview** Correction de l'échec de l'aperçu Office lorsque des attributs contiennent un `>` non échappé (PR #730)
- **wsl** Correction de l'analyse des points de montage WSL sans séparateur d'options après la racine du lecteur (PR #737)
- **update** Correction des comparaisons de versions pour ne plus valider les chaînes invalides (PR #736)

### v2.21.0-beta.13

**Nouveautés**
- **ai** Étendre l’extraction du contexte de conversation pour la prédiction d’intention et l’amélioration des invites, avec nombre de tours, limite de caractères et activité d’outils configurables (PR #714)
- **sidebar** Ajouter une option (désactivée par défaut) pour afficher le nom du projet dans le sous-titre des discussions épinglées (PR #712)
- **i18n** Porter la limite du dictionnaire de traduction personnalisé à 5000 entrées et journaliser un avertissement en cas de troncature (#708, PR #711)
- **plugins** Ajouter Chat Images (mur de médias et fichiers de conversation avec aperçu et saut au message) au répertoire des extensions communautaires (PR #703)

**Corrections**
- **compat** Afficher une carte d’avis autonome en bas à droite de la fenêtre principale en cas d’incompatibilité après mise à jour, avec vérification, installation en un clic et diagnostics repliables (#704, PR #710)
- **update** Reporter la récupération d’un service géré par l’hôte vers un processus détaché avec délai progressif et limite d’essais afin d’éviter les relances en boucle ou les anciens retours arrière (#693, PR #695)
- **windows** Prendre en charge l’élévation administrateur à la demande lors du redémarrage d’un client Antigravity exécuté en mode élevé (#706, PR #707)
- **native** Toujours utiliser la lecture par blocs si le chargement local des ressources échoue, exposer l’accessibilité du port de débogage et ignorer les proxies d’environnement sur les requêtes locales (#649)
- **accounts** Revenir à la lecture brute des octets sur le trousseau Linux lorsqu’un décodage UTF-8 échoue lors de la lecture des identifiants (#701, PR #705)
- **accounts** Transmettre les groupes de quota du compte lors de la vérification des modèles afin d’éviter les erreurs d’éligibilité entre groupes (PR #700)
- **ui** Détecter les panneaux d’extensions compagnon dans le volet auxiliaire droit et les exclure du basculement d’onglets voisin pour éviter toute obstruction (#691, PR #696)
- **composer** Autoriser la mise en pièce jointe `.txt` automatique des textes collés jusqu’à 1 Mo dans les fenêtres SSH distantes (#713, PR #716)
- **proxy** Prendre en charge les règles de contournement proxy multi-jokers `*.` et les domaines commençant par un point (PR #699)
- **plugins** Séparer l’utilisation de contexte du dernier tour du cumul de session pour les extensions compagnon (#697, PR #698)

### v2.21.0-beta.12

**Nouveautés**
- **ssh** Déployer et exécuter des sous-agents externes de bout en bout sur un hôte SSH distant avec confirmation explicite, permissions en lecture seule par défaut, synchronisation et suppression en un clic (PR #644)
- **ssh** Ajouter un réglage local de chemin du client SSH visible uniquement en SSH et WSL, exclu de la synchronisation multi-appareils (#672, PR #688)
- **plugins** Ajouter Overview Memo (bloc-notes local dans le panneau Aperçu) au répertoire des extensions communautaires (PR #643)

**Corrections**
- **update** Permettre au sidecar de vérifier et d'installer automatiquement une mise à jour compatible de même version majeure en cas d'échec d'injection après une mise à niveau du client, avec temporisation et protection persistante contre les boucles (PR #667)
- **accounts** Prendre en charge l'import et l'export des identifiants unifiés Antigravity 2.40+ et permettre l'adoption explicite du compte système actif après un changement externe (#668, PR #669)
- **accounts** Synchroniser le compte Antigravity sélectionné dans Orca après un changement afin d'éviter qu'Orca ne restaure l'ancien compte (#675, PR #676)
- **ssh** Lire le script d'interface par morceaux sur les fenêtres SSH et WSL2 tout en conservant l'erreur initiale pour éviter les coupures liées à la taille du message (#672, PR #686)
- **sidebar** Corriger l'application de la limite d'affichage des conversations par projet et la détection localisée de la barre latérale, en réinitialisant les groupes développés lors d'un changement (#671, PR #674)
- **composer** Réessayer la lecture des transcriptions différées en fin de tour pour déclencher la prédiction d'intention sans bloquer le focus ni utiliser le tour précédent (#677, PR #687)
- **subagents** Rétablir le basculement automatique du champ de tokens OpenAI, conserver les erreurs 429 et d'authentification sur les requêtes avec images, et corriger le proxy Claude (#680, PR #683)
- **translation** Interrompre immédiatement les tâches parallèles restantes en cas d'échec d'un lot de traduction IA et compter toutes les lettres Unicode dans les titres (#681, PR #684)
- **sync** Corriger le filtrage des répertoires supplémentaires, la réinitialisation du délai de rafraîchissement, la course entre arrêt et attachement, et le nettoyage de dossiers non vides sous Windows (#682, PR #685)
- **windows** Analyser aussi les bureaux redirigés, dossiers publics et dossiers de démarrage pour les raccourcis Windows, et ne retirer lors de la restauration que les options ajoutées par Powertools (#547, PR #690)
- **perf** Réutiliser le résultat inchangé du tableau de bord après expiration du cache pour éviter de reconstruire inutilement les caches en aval (#679)
- **perf** Libérer les étiquettes de durée détachées, cibler les analyses du menu de prompts et du repli automatique, et lire les derniers tours en ordre inverse pour la prédiction (#678)

### v2.21.0-beta.11

**Nouveautés**
- **ui** Afficher les statistiques par tour (modèle, tokens, taux de cache et coût estimé) en pied de réponse dans les conversations secondaires (#657, PR #628)

**Corrections**
- **perf** Enregistrer les caches d'utilisation et d'événements de façon incrémentale dans une base locale au lieu de réécrire des fichiers entiers à chaque requête, avec migration automatique et sauvegarde des anciens fichiers (#658, PR #659)
- **accounts** Prendre en charge le format unifié des identifiants d'Antigravity 2.40+ en local, en SSH et sous WSL2 (PR #655)
- **accounts** Détecter les changements de compte locaux sans dépendre des requêtes de quota afin d'éviter le mélange des statistiques entre comptes (#632, PR #633)
- **ui** Ne plus ouvrir automatiquement le panneau Aperçu en superposition au-dessus du chat lors du changement de conversation dans une fenêtre étroite ou divisée (#654, PR #664)
- **ui** Préserver la hauteur et le style des lignes du groupe En cours et Non lus dans la barre latérale lors du défilement de longues listes (#630)
- **composer** Réutiliser la prédiction d'intention déjà prête en recliquant dans la zone de saisie au lieu de la recalculer (#652)
- **subagents** Conserver la taille de contexte mesurée lors de la reprise de longs sous-agents externes pour éviter des compressions inutiles et accélérer les grandes compressions en parallèle (#634)
- **subagents** Conserver l'avis de limite d'étapes lorsqu'un sous-agent externe atteint son plafond et afficher la durée de l'exécution en cours lors d'une reprise (#635, PR #639)
- **update** Fiabiliser la mise à jour intégrée sous Windows en préservant le moteur de secours, les variables de proxy et des délais de téléchargement plus adaptés aux connexions lentes (#626, PR #631)
- **windows** Corriger les échecs de réveil en arrière-plan sous Windows et réparer automatiquement les anciens scripts au démarrage (PR #629)
- **wsl** Ouvrir le dossier correspondant dans l'Explorateur Windows lors de l'action Afficher dans le dossier sous WSL (#650)
- **ssh** Allonger le délai d'actualisation des statistiques SSH distantes et regrouper les requêtes simultanées identiques pour limiter les faux messages d'erreur (#636)
- **macos** Éviter de considérer une fenêtre macOS locale comme une session SSH distante lorsque des variables SSH de terminal sont héritées (PR #663)
- **i18n** Affiner les libellés chinois et anglais pour clarifier les actions de worktree et de conversation, et corriger les replis de traduction et formes plurielles (PR #641, PR #642)

### v2.21.0-beta.10

**Corrections**
- **native** Prise en charge d'Antigravity 2.41.0 et 2.41.1, corrigeant les infobulles et la liste des conversations dans la barre latérale qui empêchaient l'interface du plugin de se charger (#648, #660, PR #651, PR #653)
- **stability** Arrête la réinjection répétée du script d'interface après une erreur de compatibilité afin d'éviter la hausse continue de la mémoire ou les plantages (#661, PR #662)

### v2.21.0-beta.9

**Nouveautés**
- **quota** Ajouter un graphique en barres repliable d'historique de quota sur la page Comptes et quota, affichant l'estimation du cycle précédent une fois replié et les estimations par semaine ou par fenêtre de 5 heures une fois déplié (#620)

**Corrections**
- **macos** Conserver les paramètres de débogage et de proxy lors du redémarrage automatique ou du changement de compte sur macOS afin d'éviter les redémarrages répétés (#623)
- **perf** Mettre en pause l'animation lumineuse du champ de saisie lorsque l'onglet est masqué, hors écran ou inactif, et respecter la limite d'images par seconde pour réduire la charge GPU (#625)

### v2.21.0-beta.8

**Nouveautés**
- **usage** Détecter automatiquement les sessions Antigravity hébergées par Kettu et attribuer la consommation par compte (#612)
- **update** Autoriser la mise à jour du plugin lorsque `~/.gemini` est un dépôt Git de dotfiles via une variable d'environnement (#607, #616)

**Corrections**
- **ui** Empêcher les tildes simples dans les réponses (comme les plages numériques) d'apparaître barrés tout en conservant le double tilde standard (#618)
- **perf** Éviter les réécritures complètes répétées du cache d'utilisation et des échantillons de quota en veille (#617)
- **usage** Regrouper les dossiers de session des versions récentes d'Orca en une seule source et attribuer les sessions passées à leur compte (#608, #609)
- **composer** Convertir les fichiers texte, code et journaux collés localement en références de chemin comme lors du glisser-déposer natif (#597)
- **drafts** Assouplir la vérification de réception d'envoi et ne plus remplir silencieusement un message déjà envoyé pour limiter les faux avertissements (#606)
- **translation** Isoler le texte source de la traduction de réflexion et rejeter les réponses détournées pour éviter de corrompre le cache (#604, #610)
- **subagents** Autoriser le niveau de raisonnement persistent pour GPT-6.3 Astra et le reconnaître dans la détection légère automatique (#605, #613)
- **i18n** Appliquer le dictionnaire personnalisé (`custom-i18n.json`) aux messages d'accueil et suggestions de la page d'accueil (#614)
- **windows** Corriger la détection des processus lorsque le nom d'utilisateur Windows contient des caractères non ASCII ou des parenthèses (#606, #615)
- **privacy** Masquer les en-têtes d'authentification Basic et les clés secrètes d'accès (#570, #571)

### v2.21.0-beta.7

**Nouveautés**
- **translation** Choisissez Google, Microsoft ou un modèle IA personnalisé. Seul le mode gratuit automatique alterne entre Google et Microsoft (#444)
- **subagents** Désactivez la recherche web intégrée pour chaque fournisseur personnalisé (#595)
- **plugins** Ajout du module complémentaire Pi CLI à la liste communautaire (#493)

**Corrections**
- **accounts** Les comptes et notes sont préservés si la liste des comptes est illisible (#581, #600)
- **native** Correction des reconnexions en boucle après une longue ouverture de la fenêtre (#572)
- **macOS / Linux** Correction des échecs de réveil en arrière-plan et des fenêtres intempestives après une mise à niveau sur macOS et Linux (#584)
- **update** La désactivation des vérifications annule les installations automatiques en attente. Les fenêtres partagent les réglages et signalent moins de faux échecs (#582)
- **composer** Les modifications conservent les références de fichiers et les sauts de ligne sans écraser le brouillon en cas d’échec du renvoi (#579)
- **progress** Les outils encore actifs restent visibles et les erreurs et tâches du tour précédent disparaissent (#576)
- **usage** Prise en compte des nouvelles sessions Orca et correction des noms de modèles et du détail de la consommation (#583, #598, #599)
- **translation** Les traductions en cours ne remplissent plus le cache après sa suppression (#578)
- **ui** Les chiffres du bas restent stables, la barre latérale suit la couleur du thème et les statistiques reprennent la taille du texte des menus natifs (#569, #596, #601)
- **drafts** Les anciens brouillons ne remplacent plus les nouveaux et ne réapparaissent plus après suppression. La dernière sauvegarde est conservée pour les textes trop longs et la récupération manuelle est possible si l’envoi reste incertain (#580)
- **prompts** Protection des bibliothèques de prompts illisibles, correction des validations involontaires pendant la saisie et affichage du nombre réellement importé (#577)

### v2.21.0-beta.6

**Corrections**
- **native** Prise en charge d'Antigravity 2.40.0. Après la mise à jour, l'interface du plugin s'affiche de nouveau au lieu de rester bloquée en attente de la fenêtre Antigravity (#573, PR #591)

### v2.21.0-beta.5

**Nouveautés**
- **accounts** Lors de l'ajout d'un compte, si le navigateur ne termine pas la connexion seul, vous pouvez coller le lien de retour localhost de la barre d'adresse pour continuer
- **accounts** Exportez les comptes de cet ordinateur dans un fichier et importez-les sur un autre, en choisissant les comptes dans les deux sens. Les comptes importés sont vérifiés au premier changement et, s'ils sont invalides, le compte précédent est rétabli (Windows)
- **accounts** Refonte de la fenêtre d'ajout de compte, qui affiche maintenant les comptes contenus dans le fichier choisi
- **subagents** Envoyez des instructions supplémentaires à un sous-agent externe en cours d'exécution sans l'arrêter, et les sous-agents peuvent poser une question à la conversation principale quand ils ont besoin d'une décision (PR #555)
- **ui** Nouveau bouton pour redémarrer Antigravity dans le panneau rapide et la page complète (PR #558)
- **plugins** Ajout d'Agent Team et de Follow-up Suggestion Cards à la liste des plugins de la communauté (PR #557, PR #563)

**Correctifs**
- **composer** Les messages déjà envoyés ne réapparaissent plus dans le champ de saisie quand vous revenez à une conversation (#516, #564, #565, PR #550)
- **codex** Codex du Microsoft Store n'est plus signalé comme non installé quand sa détection prend trop de temps (#568)
- **update** Les mises à jour dans l'application n'échouent plus à chaque fois avec le message indiquant qu'une mise à jour est en cours (#475)
- **accounts** La confirmation à l'activation du changement de compte indique maintenant qu'alterner entre comptes pour contourner les limites d'utilisation peut enfreindre les Conditions d'utilisation de Google (#567)
- **macos** Les appels d'outils MCP ne sont plus tous bloqués après l'installation sur macOS (#554, PR #562)
- **ui** Le bouton du mode vocal ne reste plus visible quand l'option pour le masquer est activée (#559, PR #560)
- **subagents** Suppression du cadre bleu carré autour du champ de saisie de la barre latérale des sous-agents (#553)
- **launcher** Le message au démarrage donne maintenant la vraie raison, Powertools ne s'est pas chargé avec Antigravity cette fois, au lieu d'annoncer une mise à jour (#547)
- **ssh** En SSH, un Node distant compatible avec les statistiques est privilégié ; s'il est trop ancien, les statistiques de session demandent Node.js 22.13 ou plus récent (#539)
- **outline** Les points de navigation de l'aperçu et de la barre latérale ne sont plus décalés dans les conversations avec modifications en ligne ou retours en arrière (#561)
- **quota** L'estimation à 100 % du quota hebdomadaire n'est plus beaucoup trop basse quand les échantillons sont nombreux (#548)
- **subagents** Les sous-agents externes limitent les nouvelles tentatives lors de la compaction du contexte ou d'appels d'outils mal formés, et la conversation principale est toujours réveillée si l'hôte MCP s'arrête de façon inattendue (PR #543, PR #556)

### v2.21.0-beta.4

**Nouveautés**
- **composer** Avec la prédiction d'intention activée, chaque conversation au premier plan ou en arrière-plan prépare et met en cache une suggestion à la fin d'une réponse, affichée dès votre retour sans clic (#536)

**Correctifs**
- **subagents** Correction de l'absence de réveil de la conversation principale quand le premier envoi échoue après la fin d'un sous-agent externe ; l'erreur réelle est conservée (#540)
- **sidebar** Le nom du projet n'est plus répété dans les titres avec date de création quand Antigravity 2.39 regroupe par projet (#537)
- **edit** Entrée et Échap fonctionnent de nouveau lors de la modification d'un message sur place, et la zone de saisie ne reste plus dans un ancien message (PR #538)

### v2.21.0-beta.3

**Nouveautés**
- **usage** Les requêtes des sessions Antigravity Cloud que vous ouvrez sont comptées dans les statistiques d'utilisation avec la source Cloud, filtrables et incluses dans l'estimation du quota du compte actuel (#517)
- **pricing** Modifiez le prix ou le multiplicateur de chaque modèle sur la page Tarifs ; les modifications sont conservées après une nouvelle récupération des prix et un redémarrage, et peuvent être réinitialisées ligne par ligne. Carbon utilise par défaut 3 fois le prix officiel de l'API pour estimer le quota (#520, PR #529)
- **ui** Nouveau réglage de police pour le code ; vide, il suit la police de l'interface (PR #519)
- **files** Raccourci facultatif touche de modification + clic pour afficher un fichier dans son dossier depuis les liens du chat et l'arborescence, désactivé par défaut (PR #526)
- **composer** Cliquez sur l'indication `[Tab]` des prédictions de la zone de saisie pour insérer la suggestion (PR #535)
- **composer** Les brouillons de la zone de saisie sont enregistrés en continu ; le texte non envoyé survit aux redémarrages, mises à jour et plantages (#516)
- **providers** Les requêtes vers OpenCode Go en fournisseur personnalisé restent automatiquement dans la même session, sans réglage supplémentaire (#527)
- **plugins** Ajout du plugin compagnon NOOA Context au répertoire sélectionné (PR #532)

**Correctifs**
- **settings** Les réglages enregistrés ne sont plus remis par défaut lorsque le fichier de réglages n'a pas pu être lu au démarrage (#534)
- **stats** La vitesse moyenne ne peut plus s'afficher au-dessus de la vitesse maximale (#534)
- **translate** La traduction IA personnalisée ne répond plus aux résumés d'étapes et de commandes comme à des instructions, n'enregistre plus les traductions vides du raisonnement comme réussies et traduit aussi les blocs de raisonnement chargés tardivement (#523, #524, #525)
- **ui** Correction des infobulles décalées des points du sommaire lorsque le sommaire de la conversation est toujours affiché (#530, PR #533)
- **wsl** Correction de la demande de redémarrage répétée sous WSL2 lorsque appendWindowsPath vaut false (#518)

### v2.21.0-beta.2

**Nouveautés**
- **sidebar** Tri naturel des projets de la barre latérale par nom (préfixes numériques triés par valeur, projets de plugins toujours à la fin), avec bascule croissant/décroissant en un clic dans le menu de la barre latérale et les réglages, ainsi que reclassement automatique à la création ou au renommage (#490)
- **subagents** Ajout d'un mode Git worktree isolé en option avec outils de diff, de fusion et de nettoyage pour modifier le code en parallèle sans écraser la copie principale (#465, PR #498)
- **subagents** Prise en charge des pièces jointes image locales et des dossiers de compétences locaux en lecture seule pour les travailleurs API directs, avec un outil permettant d'arrêter un travailleur en cours à la demande (PR #501, PR #509, PR #510)
- **ui** Ajout d'un aperçu en direct du faisceau de bordure actif dans les réglages avec mise à jour immédiate de la palette, de la vitesse et de l'épaisseur (PR #489)
- **quota** Détection automatique de l'adresse e-mail Orca, interrupteur d'attribution de quota par source externe et correction des cycles réinitialisés à 100 % (PR #503)

**Correctifs**
- **perf** Suppression de la boucle CPU en arrière-plan lorsque la traduction automatique des titres de nouvelles conversations est activée (#491, PR #506) et accélération du démarrage sur Antigravity 2.39 (PR #505)
- **subagents** Réconciliation des travailleurs restés « en cours » après un arrêt brutal de l'hôte afin de pouvoir les arrêter ou les effacer (#496, #515, PR #504), suppression de la limite d'étapes par défaut en API directe avec coupe-circuit en cas d'échecs répétés (#499), conservation des limites de contexte et de sortie des modèles récupérés et relèvement de la limite de sortie Anthropic par défaut à 16 384 (#512, #514)
- **progress** Correction du chronomètre des outils parallèles, du suivi d'activité et des badges en double dans l'aperçu (PR #513)
- **proxy** Allongement du délai de négociation TLS du proxy et nouvelle tentative en cas de coupure passagère (PR #500)
- **i18n** Traduction de la réflexion et des résumés d'étapes dans les questions annexes (`/btw`) (#508, PR #511) et finition des derniers libellés en chinois traditionnel sur l'écran d'accueil (#497)
- **ui** Suppression des éléments résiduels (anneau, épinglage de l'aperçu et modification du titre) lorsque les options d'interface sont désactivées (PR #502) et correction de la copie de fichiers sur macOS pour les chemins contenant des espaces ou des caractères non ASCII (#507)

### v2.21.0-beta.1

**Nouveautés**
- **prompts** Le menu natif `+` de la zone de saisie propose « Insérer un prompt ». Le panneau compact à deux colonnes permet de rechercher, de regrouper, de prévisualiser, d’ajouter, de modifier et de supprimer des prompts sur place, ainsi que de les importer et de les exporter en JSON. Un clic droit permet d’enregistrer le texte sélectionné comme prompt (d’après la PR #460)
- **sidebar** Le groupe de suivi de la barre latérale peut afficher chaque entrée sur une ligne. La couleur du titre, les espacements et le comportement à l’ouverture et à la fermeture suivent ceux de la barre latérale native d’Antigravity 2.39 (#480)
- **proxy** Un réglage du proxy autonome permet aux sous-agents externes de se passer du proxy du plugin (#481)

**Correctifs**
- **quota** L’estimation du coût du quota hebdomadaire reste visible lorsque quelques requêtes n’ont pas de tarif et reprend après un retard d’enregistrement de l’utilisation. Les tarifs publics standard de Gemini 3.5 / 3.7 Flash ont été ajoutés et le réglage du tarif de lancement expiré a été retiré
- **i18n** Les menus contextuels natifs du système dans Antigravity 2.39 sont traduits dans les 13 langues (PR #486). Les clics sans effet et les libellés mêlant plusieurs langues dans le sous-menu de suivi de la barre latérale ont été corrigés (PR #484)
- **subagents** Les changements d’autorisation lors des relances s’appliquent à la session active du sous-agent externe. La réactivation automatique native est rétablie (#479). La fenêtre de contexte d’un million de tokens de DeepSeek V4 est reconnue et un échec de la compression anticipée du contexte ne bloque plus la session (PR #483)
- **ui** L’indicateur de chargement de la prédiction d’intention apparaît dans la zone de saisie sans ajouter de ligne (#480)
- **update** Amélioration de la récupération après une mise à jour interrompue et de la vérification de l’état du client (#477), ainsi que de la récupération au démarrage d’Antigravity 2.39 et de la protection des données de quota en cache (#478). Le bandeau signale la raison d’un échec de changement de compte (PR #482)
- **sidecar** Les vérifications en arrière-plan sont suspendues si la fenêtre est masquée, avec des délais plus longs entre les tentatives si le port est inaccessible (PR #485)

### v2.20.0

**Nouveautés**
- **stable** Regroupe `v2.20.0-beta.1` à `beta.23` en Stable : compatibilité et quotas Antigravity 2.39.0, moteur local Claude Code CLI avec réveil automatique natif (#437), détection ACP externe unifiée avec attribution par compte, barre de branches Git, aperçus hors ligne Office et HTML local, gestionnaire CSS multi-thèmes, synchronisation WebDAV, améliorateur de prompts, repère de rythme hebdomadaire sur 7 jours, comparaison des variantes de routage, masquage de confidentialité (PR #433) et catalogue d’extensions incluant Agent Commander ACP Bridge (PR #466)
- **i18n** Option indépendante pour traduire l’interface native d’Antigravity tout en pouvant la laisser en anglais (#470, PR #471)
- **ui** Réglage de l’épaisseur du faisceau animé autour de la zone de saisie pendant le travail (PR #445)
- **subagents** Transmission en direct de l’utilisation du contexte dans les résultats des sous-agents externes (PR #426)

**Corrections**
- **perf** Réduit la charge de traduction pendant le streaming et met en pause l’observation lorsque l’interface hôte reste en anglais (#452)
- **update** Corrige les échecs de mise à jour Windows sur les chemins non ASCII (#454, PR #456) et réessaie en cas de verrouillage temporaire de sauvegarde (#461)
- **subagents** Récupère automatiquement les troncatures de compaction sur les modèles de raisonnement (#472, PR #473)
- **sidebar** Préserve l’ordre du groupe en cours et corrige les disparitions avec l’option Conserver les lus (PR #450)
- **ui** Aligne le badge `[Tab]` et le bouton d’actualisation (PR #451), harmonise la taille de police du modèle réel et améliore la correspondance Markdown pour la prédiction (#458)
- **sidecar** Ajoute des horodatages aux journaux d’état (#453), ignore la réparation des lanceurs lorsque désactivé et ajoute un avertissement FAQ au changement automatique de compte (#444)
- **ssh** Porte le délai après échec d’authentification SSH à 5 minutes avec une aide plus claire pour la configuration des clés (#463)

</details>

<details>
<summary>Historique Bêta de v2.20.0 (v2.20.0-beta.1 - v2.20.0-beta.23)</summary>

- **v2.20.0-beta.22 - beta.23** : Compatibilité et quotas Antigravity 2.39.0, accueil traduit en 13 langues (#443), option pour masquer le bouton vocal (#447) et traduction des nouveaux fils épinglés (#420, #449).
- **v2.20.0-beta.20 - beta.21** : Réveil natif des sous-agents (#437), verrouillage de modèle (#422), découverte ACP externe unifiée, masquage de confidentialité (PR #433), repli des mises à jour (#430) et améliorations de performances, d’ouverture de dossier et de relance macOS (#427, #432, #442).
- **v2.20.0-beta.16 - beta.19** : Limite de contexte par session (#417), protocole d’adaptateur compagnon (#406), suivi Orca ACP (PR #413), comparateur de variantes (#392, PR #402), actualisation intégrée des suggestions (PR #404) et améliorations Windows, proxy, barre latérale et SSH (#398, #399, #416, PR #418).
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
