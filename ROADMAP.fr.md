# Roadmap de Sulfur

[English](ROADMAP.md) · **Français**

Orientation prévue pour Sulfur, par ordre de priorité. Les versions regroupent le travail par thème,
sans date fixée. Plus un élément est bas dans la liste, moins il est certain et plus il peut changer.

## Initialisation

- [X] Socle modulaire Electron + React + TailwindCSS : modules en deux parties, process principal (IPC)
  et interface
- [X] Module **OPC UA** : serveur simulé (variables modifiables en marche) et client (navigation,
  lecture / écriture, abonnements) ; modes et politiques de sécurité, utilisateurs avec mots de
  passe hachés, magasins de certificats avec approbation
- [X] Module **Modbus TCP** : serveur (quatre tables, points simulés typés) et client (décodage,
  scrutation) ; Modbus/TCP Security (TLS mutuel, autorisation par rôle), liste blanche d'adresses IP,
  limitation de débit, mode lecture seule, journal de sécurité
- [X] Page Informations (adresses IP, système ; sous Windows en administrateur, réglage des cartes
  réseau : activation, DHCP ou adresses fixes, passerelle, DNS), page Paramètres
- [X] Anglais (par défaut) et français, thèmes clair et sombre, sections réductibles

## Stabilisation

Fiabiliser l'existant avant d'ajouter des fonctionnalités.

- [X] **Sauvegarde des configurations** : aujourd'hui, les réglages des serveurs et des clients sont
  perdus à la fermeture. Les enregistrer par module et les restaurer au démarrage.
- [X] **Import / export** des configurations en JSON, pour partager un banc de test.
- [X] **Tests automatisés dans le dépôt** : tests OPC UA, Modbus et traductions avec Vitest
  (`npm test`).
- [X] **Intégration continue** (GitHub Actions) : build, tests et lint à chaque pull
  request, installeurs à chaque tag de version.
- [X] **Lint et formatage** : ESLint + Prettier avec une configuration commune.
- [X] **Packaging** : icône de l'application, installeurs Windows (NSIS), Linux (AppImage, .deb) et
  macOS (DMG) produits par la CI.
- [X] **Mises à jour** : nouvelles versions détectées depuis les releases GitHub, téléchargées et
  installées depuis les paramètres (Windows, AppImage, .deb ; sous macOS, lien vers la release).
  Recherche automatique désactivable.
- [X] **Serveurs et clients multiples** : autant d'instances que nécessaire par module, aucune par
  défaut (socle du SDK : `defineInstances`, `InstancesPage`).
  - [X] Socle (SDK, activité, simulateur, courbes, migration des configurations) et module Modbus.
  - [X] Autres modules de protocole : OPC UA, HTTP, NTP, Siemens S7, MQTT, SNMP, Syslog, DNS,
    DHCP, LDAP / RADIUS, TFTP, FTP / SFTP, CoAP / LwM2M.
  - [X] S7CommPlus (autrefois module additionnel Siemens S7 Enhanced), intégré au module Siemens S7.

## Fonctions de simulation

Rendre les simulateurs plus utiles pour tester des équipements et logiciels réels.

- [X] **Injection de défauts** : délais de réponse, coupures de connexion, exceptions forcées (Modbus) ou
  codes d'état d'erreur (OPC UA), pour tester le comportement des clients en cas de problème.
- [X] **Scénarios** : enchaîner des évolutions de valeurs dans le temps (scriptées ou enregistrées) et
  les rejouer (module Simulateur, comme l'injection de défauts).
- [X] **Flux de nœuds** à la manière de Node-RED : éditeur graphique, flux déployés qui tournent en
  continu (déclencheurs, points, rampes, défauts, logique, fonction JavaScript, générateurs,
  débogage) ; remplacent les scénarios, convertis automatiquement.
- [X] **Courbes et enregistrement** : graphiques des valeurs surveillées, export CSV (module Courbes).
- [X] **OPC UA** : tableaux et types structurés, méthodes, événements et alarmes, lecture d'historique,
  import d'espace d'adressage (NodeSet2 XML).
- [X] **Modbus** : explorateur de registres côté serveur, plusieurs Unit ID sur un même serveur
  (simulation de passerelle), identification de l'équipement (fonction 43 / 14), lecture/écriture
  multiple (fonction 23).

## Modules standard et additionnels

Sulfur est distribué sous [licence Apache 2.0](LICENSE). L'application et les modules **standard**
sont intégrés à ce dépôt ; les modules **additionnels**, marqués *(additionnel)* dans cette
roadmap, sont distribués en paquets séparés et installés à la demande. Un module additionnel est
gratuit ou payant, au choix de son développeur ; un module payant s'évalue gratuitement en mode
d'essai avant l'achat d'une licence. Chacun peut créer son propre module avec le SDK de module et
l'installer dans Sulfur, sans validation ni signature. Les modules sans marque sont standard.

| Type                                      | Modules                                                                                                         |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| **Standard** (intégrés)                   | OPC UA, Modbus (TCP, RTU, ASCII), HTTP / REST, NTP, MQTT, SNMP, Syslog, DNS, LDAP / RADIUS, FTP / SFTP, TFTP, Proxy TCP / UDP, DHCP, CoAP / LwM2M, Siemens S7, PLCSim Advanced, Autorité de certification, Explorateur réseau, Terminal série, Simulateur, Courbes |
| **Additionnels** (paquets séparés)        | Sparkplug B, EtherNet/IP (CIP), BACnet/IP, OPC UA PubSub, Mitsubishi MC / SLMP, Omron FINS, Beckhoff ADS, KNX/IP, PROFINET DCP, IEC 60870-5-104, DNP3, IEC 61850, DLMS/COSEM, M-Bus, PTP |

Structure à mettre en place avant le premier module additionnel :

- [X] **Licence** : Apache-2.0 pour l'application et les modules standard, [CLA](CLA.md) des
  contributeurs signé à la première pull request.
- [X] **Manifeste de module** : identifiant, version, édition (`standard` / `additional`), version
  de l'API de module requise et version minimale de Sulfur ; un module incompatible est refusé avec
  un message clair (listé dans Paramètres → Modules).
- [X] **SDK de module** : publier le contrat de module (`ctx.handle` / `emit` / `expose` / `peers`,
  points de données, outils de traduction, composants d'interface communs) sous forme de paquet
  versionné, pour développer les modules additionnels, y compris les modules propres aux
  utilisateurs, hors de ce dépôt. L'API de module suit le versionnage sémantique.
  `@azerxim/sulfur-sdk` (`packages/sdk`, déclarations TypeScript incluses), utilisé par tous les
  modules intégrés et publié sur GitHub Packages sur les tags `sdk-v*`.
- [X] **Modules externes** : `src/main/modules.js` et `src/renderer/src/modules.js` deviennent un
  registre alimenté par les modules intégrés et par les paquets de modules installés dans le dossier
  des données utilisateur. L'interface d'un module externe est chargée dynamiquement (protocole
  dédié) et partage React et les composants d'interface via le SDK au lieu de les embarquer à
  nouveau. Paquets (`module.json` + fichiers construits) produits par `buildModule`
  (`@azerxim/sulfur-sdk/build`), servis par le protocole `sulfur-module://`, styles Tailwind sur le
  thème de Sulfur (`@azerxim/sulfur-sdk/module.css`) ; chargement à activer dans Paramètres →
  Modules, actualisation sans redémarrer Sulfur.
- [X] **Paquets de modules** : archive d'un module en un seul fichier (`module.json` + fichiers
  construits), non signée. Installation, mise à jour et suppression des modules depuis une page
  *Modules* des Paramètres ; comme un module s'exécute avec les droits du process principal,
  l'éditeur et la version demandée sont affichés et l'installation est confirmée explicitement.
  Fichier `<id>-<version>.sulfur-module` (ZIP) produit par `packModule` (`@azerxim/sulfur-sdk/build`),
  lu avec des limites (chemins relatifs, 2000 fichiers, 200 Mo, CRC) ; champ `author` facultatif
  dans le manifeste ; Paramètres → Modules → *Modules externes* : *Installer un paquet…*, liste des
  paquets installés et suppression, actualisation automatique quand les modules externes sont
  chargés.
- [X] **Configurations** : à l'import, les sections d'un module non installé sont conservées et
  signalées (elles sont ignorées aujourd'hui).
  Conservées dans `<userData>/modules/<id>/config.json`, appliquées (avec `migrateConfig`) une fois
  le module installé et chargé, et reprises par l'export suivant.
- [X] **Guide de développement de module** : documentation et modèle de module (SDK, `buildModule`,
  empaquetage), pour que les utilisateurs puissent créer et partager leurs propres modules.
  [Guide](docs/fr/module-guide.md) (EN / FR) et modèle dans `examples/module-template` (compteur publié
  comme point de données), construit et exécuté par les tests.
- [X] **Extensions de modules** : un module additionnel ajoute un onglet à la page d'un module
  standard (API des modules 1.2, voir la [roadmap du SDK](packages/sdk/ROADMAP.fr.md)). L'hôte des
  modules rassemble les onglets déclarés par les modules chargés et les fournit à leur cible ; les
  modules extensibles les affichent après leurs propres onglets (Siemens S7 d'abord, puis OPC UA).
  Les onglets suivent l'activation, la désactivation et l'actualisation du module qui les apporte ;
  Paramètres → Modules indique quel module un paquet complète.
- [ ] **Licences et mode d'essai** des modules additionnels payants (API des modules 1.3, voir la
  [roadmap du SDK](packages/sdk/ROADMAP.fr.md)) ; les modules gratuits ne sont pas concernés.
  - **Mode d'essai** : à sa première activation, un module payant fonctionne complètement pendant
    une durée fixée par son éditeur dans le manifeste (30 jours par défaut). À la fin de l'essai, le
    module reste installé et ses configurations sont conservées ; il choisit ce qui reste disponible
    (par exemple consultation seule, sans démarrer de serveur ni de client) jusqu'à l'import d'une
    licence. Une seule période d'essai par module et par version majeure.
  - **Licence hors ligne** : fichier signé (Ed25519) par l'éditeur du module (client, module, nombre
    de postes, date de fin de maintenance), vérifié sans connexion avec la clé publique du
    manifeste ; une licence couvre les versions publiées avant la fin de sa maintenance.
  - **Paramètres → Modules** : état de chaque module (gratuit, essai avec les jours restants, sous
    licence, licence expirée), import et retrait du fichier de licence, lien d'achat de l'éditeur.
  - Aucune connexion ni compte requis ; l'essai et la licence reposent sur la bonne foi de
    l'utilisateur, sans protection contre la copie.

## Nouveaux modules : outils

Outils transverses qui servent à tous les modules et facilitent la mise en place d'un banc de test.

- [X] **Autorité de certification** : autorités racines et intermédiaires (ECDSA, RSA), import
  d'une autorité existante (certificat et clé, certificat seul en lecture seule, fichier PKCS#12
  actuel ou ancien), import d'un certificat déjà signé (rangé sous son autorité émettrice, avec ou
  sans sa clé), émission par profil (serveur / client TLS, application OPC UA,
  Modbus/TCP Security avec rôle), signature de CSR, révocation et CRL, export PEM / DER / chaîne /
  PKCS#12, sans passer par OpenSSL ; ACME : client (signataires externes comme Let's Encrypt ou
  step-ca, défis HTTP-01 / DNS-01, renouvellement, révocation) et serveur (Certbot et équipements
  compatibles obtiennent leurs certificats des autorités de Sulfur)
  - [ ] installation directe des certificats émis dans les magasins des modules de Sulfur
- [X] **Explorateur réseau** : cibles limitées aux réseaux privés (10.0.0.0/8, 172.16.0.0/12,
  192.168.0.0/16) : adresses, réseaux CIDR, plages et noms d'hôte vérifiés, réseaux privés du PC
  proposés. Recherche de 16 services d'automatisme, d'informatique et d'accès à distance (TCP et UDP,
  ports modifiables, connexions simultanées, progression, arrêt), puis identification en lecture
  seule : Modbus 43 / 14, listes d'état S7, FindServers / GetEndpoints OPC UA, ListIdentity
  EtherNet/IP, Who-Is BACnet, groupe `system` SNMP, MQTT, HTTP, NTP, bannières, RDP ; noms DNS,
  filtre, export CSV / JSON et *Ouvrir dans…* (client déjà réglé dans le module concerné).
- [X] **Terminal série** : liaisons RS-232 / RS-485 (tous les réglages de ligne, lignes de contrôle
  DTR / RTS / CTS / DSR / DCD, BREAK), envoi en texte ou en hexadécimal (en continu au besoin), journal
  hexadécimal avec découpage des trames et export, passerelle série ↔ TCP brute (serveur TCP), points
  de données pour le simulateur
  - [ ] passerelle RFC 2217 (réglages de ligne changés par le client TCP) et mode client TCP

## Nouveaux modules : informatique et supervision

Protocoles plus simples, rapides à livrer, utiles pour superviser et intégrer des équipements.

- [X] **MQTT** : broker et client, TLS, simulation de topics
- [ ] **Sparkplug B** *(additionnel)* : au-dessus du module MQTT
- [X] **SNMP** : agent et manager, v1 / v2c / v3 (authentification et chiffrement USM), MIB simulée
  et traps
- [X] **Syslog** : serveur et émetteur, UDP / TCP / TLS
- [X] **HTTP / REST** : serveur simulé et client (JSON, webhooks, HTTPS, authentification)
- [X] **NTP** : serveur de temps simulé, y compris une heure volontairement décalée pour tester
  l'horodatage et la validité des certificats sur les équipements
- [X] **Proxy TCP / UDP** : relais placé entre un client et un équipement réels (plusieurs
  redirections port local → hôte:port distant), journal des échanges en hexadécimal et export, et
  injection de défauts sur le trafic (latence, perte de paquets, coupures, altération de trames)
  pour tester des équipements sans les modifier
- [X] **DNS** : serveur faisant autorité (zone locale, jokers, PTR automatiques, relais vers des
  serveurs amont, UDP et TCP) et client
- [X] **DHCP** : serveur de test pour un réseau isolé, limité aux réseaux privés (10.0.0.0/8,
  172.16.0.0/12, 192.168.0.0/16) : interface choisie explicitement dont le sous-réseau est privé,
  plage contrôlée par rapport à ce sous-réseau, avertissement confirmé avant chaque démarrage, liste
  facultative d'adresses MAC autorisées, fichier journal de toutes les offres et attributions ;
  client d'essai (DISCOVER, bail, RELEASE)
  - [ ] réservations fixes (adresse MAC → adresse IP)
  - [ ] requêtes transmises par un relais DHCP (giaddr), pour les réseaux de test derrière un routeur
- [X] **TFTP / FTP / SFTP** : serveur de fichiers pour les mises à jour de firmware et les
  sauvegardes de configuration des équipements réseau et des automates
  - [X] **SFTP** : serveur (dossier confiné, mot de passe et clés publiques, lecture seule, clé
    d'hôte Ed25519) et client (parcours, transferts, empreinte épinglée)
  - [X] **TFTP** : serveur (options blksize, tsize et timeout, modes octet et netascii, envois
    autorisés ou non) et client (GET / PUT, progression, retransmissions)
  - [X] **FTP / FTPS** (même module que SFTP) : serveur (FTPS explicite et implicite, modes passif et actif, reprise,
    connexion anonyme en lecture seule) et client (parcours, transferts, dialogue de commandes)
- [X] **RADIUS / LDAP** : serveur d'authentification simulé, pour tester la connexion centralisée
  des switchs, pare-feux et IHM
  - [X] **LDAP / LDAPS** : annuaire LDIF en lecture seule (liaison, recherche, StartTLS, LDAPS,
    memberOf) et client
  - [X] **RADIUS** (même module que LDAP) : serveur (clients NAS avec secret partagé, PAP et CHAP
    pour les comptes locaux et ceux de l'annuaire LDAP, attributs de réponse dont Cisco-AVPair,
    Message-Authenticator, accounting, Status-Server) et client (Access-Request, Status-Server,
    accounting)
    - [ ] EAP (PEAP / EAP-TLS, 802.1X), MS-CHAPv2, attributs de réponse par groupe LDAP, RadSec (RADIUS sur TLS)
- [X] **CoAP / LwM2M** : serveur et client pour capteurs IoT contraints, en complément de MQTT :
  serveur CoAP simulé (observation, découverte) et client, serveur LwM2M (enregistrement, lecture,
  écriture, exécution, observation ; TLV, SenML JSON) et appareil LwM2M simulé
  - [ ] CoAP sur DTLS (`coaps`), transfert par blocs (RFC 7959), bootstrap LwM2M

## Nouveaux modules : automatismes industriels

- [X] **Modbus RTU / ASCII** : transports ajoutés au module Modbus : RTU et ASCII sur liaison série
  (esclave et maître, Unit ID 1 à 247, écritures en diffusion) et RTU over TCP
- [X] **Siemens S7** (S7comm) : automate simulé (mémoire I / Q / M / DB, points simulés,
  identification, RUN / STOP) et client (rack / emplacement ou TSAP, lecture / écriture typées,
  surveillance)
- [X] **Siemens PLCSim Advanced** : piloter des automates virtuels S7-1500 (création et démarrage
  d'instances, lecture / écriture des variables, points publiés pour le simulateur et les courbes).
  Disponible sous Windows uniquement : PLCSim Advanced doit être installé et l'utilisateur indique
  le chemin de ses DLL (API Simulation Runtime) dans les réglages du module.
  - [X] Plusieurs Runtime Managers à la fois : ce PC et autant de PC distants que voulu, chacun
    avec sa connexion au démarrage ; instances désignées « PC/nom »
  - [X] Table des variables partagée par les onglets, arborescence des blocs, structures et
    tableaux (tableaux de structures développés)
  - [X] Onglet Bulk : modifications groupées des variables choisies par expression régulière
    (écriture avec groupes capturés, inversion, incrément), aperçu filtrable, confirmation et
    annulation de la dernière opération, préréglages, import / export CSV, aide à l'écriture des
    expressions (aide-mémoire, jokers, choix dans l'arborescence), écriture facultative sur toutes
    les instances sous tension de tous les PC connectés
  - [ ] Forçage : valeur réécrite à chaque cycle de lecture pour rester figée malgré le programme
  - [ ] Accès aux blocs de données par adresse (`DB1.DBW0`), en plus des zones I, Q et M
  - [ ] Mode synchronisé / pas à pas : vitesse du temps de simulation, pause, cycle par cycle
  - [ ] Lecture sur les événements de fin de cycle de l'automate, plus rapide et cohérente qu'une
    lecture périodique
  - [ ] Surveillances regroupées et exportées (CSV, table de visualisation TIA Portal)
  - [ ] Sauvegarde et restauration de l'état d'une instance (mémoire, valeurs) pour revenir à un
    point de départ de test
  - [ ] Démarrage automatique d'une liste d'instances (mise sous tension, RUN, adresses IP
    prédéfinies) au lancement de Sulfur
  - [ ] Actions sur plusieurs instances à la fois (tout en RUN ou en STOP)
  - [ ] Statut de licence et tampon de diagnostic de la CPU dans la carte Instances
  - [ ] Reconnexion automatique du pont PowerShell après un arrêt imprévu (délai croissant entre
    les tentatives)
  - [ ] Lecture découpée en lots pour les tables de plusieurs milliers de variables
- [X] **Siemens S7 : S7CommPlus** (autrefois module additionnel Siemens S7 Enhanced, intégré au
  module Siemens S7 dans Sulfur 0.8) : protocole des S7-1500 (firmware V2.9 et suivants) et
  S7-1200 (V4.5 et suivants) sur TLS 1.3. Une CPU simulée, deux protocoles : S7comm et S7CommPlus
  sur le même port, sur les mêmes blocs et valeurs (accès symbolique aux points, blocs optimisés
  réservés à S7CommPlus, niveaux de protection et mot de passe, RUN / STOP et défauts communs).
  Client S7 avec choix du protocole : accès symbolique sans PUT / GET, exploration des blocs,
  structures et tableaux, authentification, certificat épinglable, surveillance publiée comme
  points. Types communs aux deux protocoles (LInt, ULInt, LWord, WChar, WString, Time, LTime, Date,
  Time_Of_Day) et tableaux ; reprise des réglages de Siemens S7 Enhanced
  - [ ] essais avec une CPU réelle et PLCSim Advanced
  - [ ] abonnements à la place de l'interrogation périodique, alarmes
  - [ ] types DTL, Date_And_Time, LDT, LTOD, S5Time, tableaux à plusieurs dimensions, tableaux de
    structures dans l'automate simulé
- [ ] **EtherNet/IP (CIP)** *(additionnel)* : automates Rockwell / Allen-Bradley
- [ ] **BACnet/IP** *(additionnel)* : gestion technique du bâtiment (CVC, éclairage)
- [ ] **OPC UA PubSub** *(additionnel)* : mode publication / abonnement d'OPC UA, en extension du module OPC UA
- [ ] **Mitsubishi MC / SLMP** et **Omron FINS** *(additionnel)* : automates Mitsubishi MELSEC et Omron
- [ ] **Beckhoff ADS** *(additionnel)* : automates TwinCAT, accès symbolique aux variables
- [ ] **KNX/IP** *(additionnel)* : gestion technique du bâtiment, en complément de BACnet/IP
- [ ] **PROFINET DCP** *(additionnel)* : découverte, nommage et adressage des équipements (sans
  l'échange cyclique temps réel, qui nécessite un pilote dédié)

## Nouveaux modules : énergie, comptage et transport

- [ ] **IEC 60870-5-104** et **DNP3** *(additionnel)* : téléconduite
- [ ] **IEC 61850** (MMS, GOOSE) *(additionnel)* : postes électriques ; nécessite une bibliothèque native (libiec61850)
- [ ] **DLMS/COSEM** (IEC 62056) et **M-Bus** *(additionnel)* : relève des compteurs d'énergie et d'eau
- [ ] **PTP** (IEEE 1588) *(additionnel)* : synchronisation précise de l'heure, en complément de NTP
  (utilisée dans les postes IEC 61850) ; précision limitée sans horodatage matériel

Chaque nouveau module suit le contrat existant (main / renderer / shared, ses propres traductions) ;
les modules additionnels utilisent le SDK de module et sont distribués en paquets séparés.
L'ordre au sein de chaque version sera fixé selon les besoins.

## Plus tard

- **Liens entre modules** : relier une variable d'un module à un autre (par exemple une variable
  OPC UA recopiée dans un registre Modbus) pour simuler une passerelle ou une installation complète.
  Déjà possible avec un flux du simulateur (*Changement de point* → *Écrire un point*) ; reste à
  proposer un lien direct, sans flux.
- **Renforcement de la sécurité** :
  - activer le sandbox de l'interface ;
  - chiffrer les configurations enregistrées qui contiennent des secrets ;
  - valider les certificats auprès d'une autorité de certification, avec listes de révocation, en
    plus de l'épinglage ;
  - jetons utilisateur X.509 pour OPC UA.
- **Interface** : plusieurs fenêtres, raccourcis clavier, revue d'accessibilité, nouvelles langues.
- **Place de marché des modules** : modules de la communauté, gratuits ou payants, publiés sur le
  [site de Sulfur](https://sulfur.topazdev.fr) (catalogue, publication avec revue, vente et
  reversement aux éditeurs). Dans l'application :
  - catalogue dans Paramètres → Modules : recherche, fiche du module, installation et mises à jour
    en un clic, à la place du téléchargement manuel du paquet ;
  - vérification de la signature des paquets de la place de marché et de l'éditeur, affichées avant
    l'installation ; les paquets installés à la main restent possibles, sans signature, comme
    aujourd'hui ;
  - achat d'un module payant depuis sa fiche, licence ajoutée ensuite automatiquement (voir
    *Licences et mode d'essai*) ;
  - fonctionne sans connexion : le catalogue est facultatif et désactivable, aucune donnée envoyée
    hors de la consultation du catalogue.

## Limites connues

- Les champs numériques utilisent le séparateur décimal du système, quelle que soit la langue de
  l'interface.
- Le code de l'interface est volumineux (≈ 2,1 Mo) et n'a pas encore été optimisé.
- Le broker MQTT ne gère pas les abonnements partagés (`$share/…`) ni l'authentification étendue de
  MQTT 5.0 (paquet AUTH).
- DHCP : Node.js ne permet pas de lier un socket à une interface (`SO_BINDTODEVICE`). Sous Linux et
  macOS, les requêtes diffusées sur les autres interfaces parviennent au serveur et à son journal ;
  ses réponses ne partent que par l'interface choisie. Le filtre MAC limite cet effet sur un PC
  relié à plusieurs réseaux. Les ports 67 / 68 demandent les droits administrateur (ou la capacité
  `CAP_NET_BIND_SERVICE`) sous Linux. Non testé sous macOS.
