# Module OPC UA

[Documentation](../README.md) · [Tous les modules](../README.md#modules) · [English](../../en/modules/opcua.md) · **Français**

- **Instances multiples** : autant de serveurs et clients que nécessaire, chacun dans son onglet,
  avec son nom et ses réglages ; aucun n'existe au départ. Une instance arrêtée peut être renommée
  ou supprimée. Ceux d'une version antérieure deviennent « Serveur 1 » et « Client 1 ».

- **Serveur** : variables simulées (sinus, rampe, aléatoire, bascule, statique) exposées sous
  `Objects`. Endpoint par défaut : `opc.tcp://localhost:4840/UA/Sulfur`. Une variable String reçoit la
  valeur générée sous forme de texte.
  - **Dossiers** : variables, méthodes et alarmes se rangent dans un dossier facultatif
    (`Ligne1/Moteur`, niveaux séparés par `/`), NodeId `ns=1;s=Ligne1.Moteur.<nom>` (`ns=1;s=<nom>`
    sans dossier). Les dossiers sont créés et retirés automatiquement, même serveur démarré, et leurs
    alarmes remontent leurs événements jusqu'à l'objet Server. Un nom n'est unique que dans son
    dossier et ne peut pas reprendre celui d'un sous-dossier voisin ; une méthode « variables » lit et
    écrit de préférence les variables de son dossier. Les points des variables sont nommés par leur
    chemin (`Ligne1/Moteur/Vitesse`). Le dossier racine des versions précédentes devient le début du
    chemin de chaque élément : leurs NodeId (`ns=1;s=Simulation.Temperature`) ne changent pas ;
  - **Tableaux** (taille fixe, éléments simulés avec un déphasage) et **types structurés**
    (ExtensionObject, champs `Nom:Type`, `[]` pour un tableau). Un champ peut être d'un autre type
    structuré (structures imbriquées, sans cycle) ou un tableau de structures ; une variable peut être
    un tableau de structures (saisie JSON `[{…}, {…}]`). La simulation d'une structure applique le
    générateur à chaque champ numérique, déphasé d'un champ à l'autre, fait basculer les booléens et
    laisse les textes inchangés ;
  - **méthodes** avec arguments d'entrée / sortie, de type de base ou structuré : écho, lecture / écriture des variables du même nom
    ou échec avec un code d'erreur choisi ;
  - **alarmes à seuils** (ExclusiveLimitAlarmType : très haut, haut, bas, très bas) acquittables, et
    émission d'**événements** à la demande ;
  - **historique** : les variables historisées conservent leurs 10 000 dernières valeurs (HistoryRead) ;
  - **import NodeSet2 XML** : les types et nœuds du fichier sont ajoutés à l'espace d'adressage ; les
    modèles compagnons requis fournis avec node-opcua (DI, Machinery…) sont chargés automatiquement.
    Les fichiers importés sont enregistrés avec la configuration.

  Variables, méthodes et alarmes se modifient serveur démarré ; les types structurés et les modèles
  importés sont chargés au démarrage.
- **Client** : connexion à n'importe quel serveur OPC UA, navigation dans l'espace d'adressage,
  lecture/écriture (y compris tableaux et structures, en JSON) et surveillance temps réel
  (abonnements). Une structure se modifie champ par champ, structures imbriquées et tableaux compris.
  Les structures propres au serveur (UDT d'automates Siemens S7-1500, types d'un modèle) sont
  décodées d'après ses descriptions de types ; si la lecture automatique échoue, les descriptions sont
  relues selon OPC UA 1.03 (dictionnaire binaire) puis 1.04 (DataTypeDefinition). En dernier recours,
  la valeur est reconstituée à partir des variables membres exposées sous la variable (et écrite
  membre par membre, sans atomicité), avec la raison de l'échec du décodage. Également : appel de méthodes, lecture d'historique, réception des événements et alarmes avec
  acquittement. Un dossier sélectionné se surveille d'un coup : « Surveiller le dossier » abonne
  toutes ses variables et celles de ses sous-dossiers (1 000 au plus, 10 niveaux), « Ne plus surveiller
  le dossier » les retire. Les nœuds surveillés sont affichés et publiés sous leur chemin. Chaque
  information du nœud sélectionné (NodeId, BrowseName, chemin, valeur, type…) se copie d'un clic, ou
  toutes à la fois avec « Copier » ; le NodeId d'un nœud surveillé aussi. Une structure surveillée
  s'affiche sur une ligne par champ (sous-structures et tableaux de structures compris, repliable).
  La carte **Changements** liste la valeur initiale de chaque variable surveillée puis chacun de ses
  changements de valeur (un par champ modifié d'une structure : `Moteur.position.x : 1 → 2`) ou de
  statut, avec filtre, pause et copie ; les 1 000 derniers sont conservés, même en changeant de page.
- **Sécurité** (serveur et client) :
  - modes `None`, `Sign`, `SignAndEncrypt` et politiques Basic256Sha256, Aes128-Sha256-RsaOaep,
    Aes256-Sha256-RsaPss (+ Basic256 / Basic128Rsa15 obsolètes) ;
  - authentification anonyme et/ou par identifiant / mot de passe (utilisateurs définis côté serveur) ;
    les mots de passe sont hachés (scrypt + sel) dès la saisie, seule l'empreinte est conservée ;
  - certificat du serveur `OPCUA@Sulfur` (généré au premier démarrage) ;
  - magasins de certificats séparés serveur / client, avec approbation des certificats rejetés depuis
    l'interface. Emplacement : `<userData>/modules/opcua/pki/{server,client}`
    (Linux : `~/.config/sulfur/…`, Windows : `%APPDATA%\sulfur\…`).
  - côté client, « Découvrir les endpoints » liste les couples mode / politique proposés par le serveur.
