# Module Explorateur réseau

[Documentation](../README.md) · [Tous les modules](../README.md#modules) · [English](../../en/modules/explorer.md) · **Français**

Recherche les équipements industriels et informatiques d'un réseau de test et les identifie,
**uniquement dans les réseaux privés** (RFC 1918) : 10.0.0.0/8, 172.16.0.0/12 et 192.168.0.0/16.

## Cibles

- **Saisie** : adresses (`192.168.1.10`), réseaux CIDR (`192.168.1.0/24`, sans les adresses de
  réseau et de diffusion), plages (`10.0.0.10-50` ou `10.0.0.10-10.0.0.50`) et noms d'hôte, séparés
  par des virgules, des espaces ou des retours à la ligne ; 4 096 adresses au maximum.
- **Vérification** : le process principal vérifie chaque saisie, à la frappe puis au lancement de la
  recherche. Une saisie qui sort des réseaux privés, même en partie, est refusée en entier, tout
  comme un nom d'hôte qui se résout en dehors (`localhost` compris). L'interface ne transmet que la
  saisie, jamais une liste d'adresses.
- **Réseaux du PC** : les réseaux privés du PC sont proposés (limités à leur /24). Le nombre
  d'adresses désignées par la saisie, la première et la dernière s'affichent sous la saisie.

## Calculateur de sous-réseau

À partir d'une adresse IPv4 et d'un masque (de /0 à /32 ; une saisie `192.168.1.10/24` règle les
deux à la fois) : réseau en notation CIDR, masque et masque générique, adresse de diffusion, plage
d'hôtes, nombres d'adresses et d'hôtes utilisables, type (privé, public, bouclage, lien local,
CGNAT, multidiffusion…) et classe historique, ainsi que l'adresse, le masque, le réseau et la
diffusion en binaire (bits du réseau en couleur). Les /31 (liaisons point à point, RFC 3021) et /32
n'ont pas d'adresse de réseau ni de diffusion réservée.

*Utiliser comme cible* reprend le réseau calculé comme cible de la recherche, s'il est privé et
compte au plus 4 096 adresses.

## Services recherchés

Chaque service s'active et ses ports se modifient (16 au plus, séparés par des virgules). Les accès à
distance sont désactivés par défaut.

| Groupe           | Service         | Ports par défaut    | Identification                                                                  |
| ---------------- | --------------- | ------------------- | ------------------------------------------------------------------------------- |
| Automatisme      | Modbus TCP      | 502                 | Identification de l'équipement (fonction 43 / 14), pour chaque Unit ID essayé   |
|                  | Siemens S7      | 102                 | Listes d'état système : référence, nom, type, n° de série, version, RUN / STOP  |
|                  | OPC UA          | 4840                | FindServers et GetEndpoints (sans session) : application, produit, sécurité     |
|                  | EtherNet/IP     | 44818               | ListIdentity : fabricant, type, code produit, révision, n° de série, nom        |
|                  | BACnet/IP (UDP) | 47808               | Who-Is / I-Am : instance de l'équipement, fabricant                             |
|                  | IEC 60870-5-104 | 2404                | Trame de test (TESTFR)                                                          |
|                  | DNP3            | 20000               | Port ouvert                                                                     |
| Informatique     | MQTT            | 1883, 8883 (TLS)    | CONNECT / CONNACK : connexion anonyme acceptée ou identifiants requis           |
|                  | HTTP / HTTPS    | 80, 443, 8080, 8443 | Page d'accueil : code de réponse, serveur, titre, certificat                    |
|                  | SNMP (UDP)      | 161                 | Groupe « system » (`sysDescr`, `sysName`…), communautés essayées en v2c puis v1 |
|                  | NTP (UDP)       | 123                 | Strate, référence, version                                                      |
| Accès à distance | SSH             | 22                  | Bannière                                                                        |
|                  | Telnet          | 23                  | Bannière                                                                        |
|                  | FTP             | 21                  | Bannière                                                                        |
|                  | VNC             | 5900                | Bannière                                                                        |
|                  | RDP             | 3389                | Négociation X.224 : sécurité proposée                                           |

L'identification n'envoie **que des requêtes de lecture** : aucune écriture, aucun démarrage ni arrêt
de CPU, aucune session OPC UA. Les services UDP sont détectés par la réponse à leur requête
d'identification. Un agent SNMP qui refuse toutes les communautés n'est donc pas détecté.

Réglages : délai d'attente (100 à 10 000 ms), connexions simultanées (1 à 512), Unit ID Modbus
essayés, emplacements de CPU S7 (rack 0), communautés SNMP, et résolution des noms DNS des
équipements trouvés.

## Recherche

1. **Services** : connexions TCP et requêtes UDP sur toutes les cibles, avec le nombre de connexions
   simultanées choisi. Une barre de progression les suit.
2. **Identification** : chaque service TCP trouvé est identifié dès sa découverte, 16 à la fois.
3. **Noms** : noms DNS (résolution inverse) des équipements trouvés.

*Arrêter* ne lance plus de sonde : celles en cours se terminent dans le délai d'attente. La recherche
se poursuit si l'on change de page ; ses résultats restent affichés jusqu'à la suivante ou jusqu'à
*Effacer*. Une recherche en cours empêche l'import d'une configuration.

## Résultats

- **Tableau** : adresse, nom, services trouvés (cadenas : port TLS) et résumé de l'identification.
  Un clic sur une ligne affiche le détail de chaque service.
- **Filtre** : sur l'adresse, le nom, les services, les ports et les champs d'identification.
- **Export** : CSV (une ligne par service, séparateur `;`) ou JSON.
- **Ouvrir dans…** : pour Modbus, S7, OPC UA, MQTT, HTTP, SNMP et NTP, crée un client (ou un manager
  SNMP) dans le module concerné, nommé d'après l'équipement et déjà réglé sur lui : adresse, port,
  Unit ID, rack et emplacement, point d'accès OPC UA, version et communauté SNMP. Le module doit être
  activé.

Le certificat du client OPC UA de l'explorateur est créé à la première identification d'un serveur
OPC UA, dans le dossier de données du module (`pki/opcua`).
