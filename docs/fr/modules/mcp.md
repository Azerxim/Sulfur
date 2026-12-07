# Module MCP

[Documentation](../README.md) · [Tous les modules](../README.md#modules) · [English](../../en/modules/mcp.md) · **Français**

Le [Model Context Protocol](https://modelcontextprotocol.io) (MCP) relie les assistants et agents IA à
des outils et des données. Le module parle MCP en **HTTP Streamable** (requêtes JSON-RPC en POST,
réponses JSON ; versions du protocole 2025-11-25, 2025-06-18 et 2025-03-26).

- **Instances multiples** : autant de serveurs simulés et de clients que nécessaire, chacun dans son
  onglet ; aucun n'existe au départ.

- **Serveur simulé** (port par défaut 3100, chemin `/mcp`) : catalogue modifiable à chaud
  - **outils** : nom, titre, description, schéma d'entrée (JSON Schema) et réponse ; la réponse est un
    gabarit (`{{zone}}` remplacé par l'argument `zone`, `{{args}}` par tous les arguments en JSON)
    rendu en texte, en JSON (`structuredContent`) ou en erreur d'exécution (`isError`) ;
  - **ressources** (URI, type MIME, contenu) et **prompts** (arguments, texte du message) ;
  - nom, version et instructions annoncés à l'initialisation.

  Sessions (`Mcp-Session-Id`) avec le client et la version du protocole de chacune, nombre d'appels
  par outil, journal dont chaque ligne déplie la requête et la réponse JSON-RPC.
- **Client** : connexion à n'importe quel serveur MCP en HTTP Streamable (réponses JSON ou SSE),
  y compris ceux de Sulfur et le pilotage IA (liste « Serveur local »), jeton facultatif ;
  explorateur des outils (arguments pré-remplis d'après le schéma), ressources et prompts ;
  historique des échanges.
- **Sécurité** : écoute sur `127.0.0.1` par défaut ; jeton « Bearer » facultatif, modifiable à chaud ;
  les requêtes d'une page web dont l'origine n'est pas locale sont refusées (protection contre le DNS
  rebinding). Définissez un jeton avant d'écouter sur une autre interface.
- Points pour le simulateur et les courbes : requêtes, sessions et appels d'outils des serveurs ;
  connexion et latence du client.
- Défauts du simulateur et du pilotage IA (serveurs simulés) : délai, absence de réponse, coupure de
  connexion, erreur JSON-RPC (-32603, -32602, -32601), réponse HTTP en erreur (500, 503, 429, 401).

## Pilotage de Sulfur par une IA

_Paramètres → Pilotage IA_ : serveur MCP de l'application (port par défaut 3200, désactivé au départ,
relancé au démarrage de Sulfur s'il est activé), indépendant de l'activation du module. Il donne à une
IA comme Claude l'accès aux **points de données** de tous les modules actifs et peut y **injecter des
défauts** :

| Outil                             | Rôle                                                                                       |
| --------------------------------- | ------------------------------------------------------------------------------------------ |
| `list_modules`                    | Modules actifs, nombre de points, défauts possibles (codes acceptés, ciblage de points)    |
| `list_points`                     | Clés des points (filtre par module, texte, points modifiables)                             |
| `read_points`                     | Valeurs courantes                                                                          |
| `write_point`                     | Écriture d'un point modifiable (désactivable)                                              |
| `inject_fault`                    | Défaut dans un module : type, réglages (`ms`, `code`), points visés, durée (désactivable) |
| `list_faults`, `clear_faults`     | Défauts injectés par l'IA, retrait d'un défaut ou de tous                                  |

L'onglet donne la commande pour Claude Code
(`claude mcp add --transport http sulfur http://127.0.0.1:3200/mcp`) et la configuration JSON des
autres clients ; il liste les défauts injectés (retirables un par un), les modules accessibles et le
journal des requêtes. Les défauts de l'IA s'ajoutent à ceux du simulateur sans les effacer ; ils sont
retirés à l'arrêt du serveur ou quand l'injection est interdite. Le jeton reste hors de l'export des
configurations.

## Serveurs MCP installés

Le module **Serveurs MCP** (groupe MCP) est **désactivé par défaut** : activez-le dans _Paramètres →
Modules_. La section **MCP** de la barre latérale regroupe alors le module MCP, la page **Serveurs MCP**
et une entrée par serveur installé, avec son état (en marche, démarrage, arrêté, en erreur). Il ne
peut pas être désactivé tant qu'un serveur est lancé.

- **Ajout** : nom, transport **stdio** (commande, arguments un par ligne, dossier de travail,
  variables d'environnement : Sulfur lance le processus et lui parle sur son entrée et sa sortie
  standard) ou **HTTP Streamable** (adresse, jeton, commande de lancement facultative), délai
  d'attente, démarrage automatique au lancement de Sulfur. Exemple : TiaMcp, transport stdio,
  commande `C:\Program Files\TiaMcp\TiaMcp.exe`.
- **Import** des serveurs déclarés dans Claude Code (`~/.claude.json`), Claude Desktop, Cursor et
  VS Code ; leurs fichiers ne sont pas modifiés.
- **Page d'un serveur** : démarrage, arrêt, redémarrage ; serveur annoncé, protocole, processus ;
  explorateur des outils, ressources et prompts ; journal (sortie d'erreur du serveur) ; historique
  des échanges JSON-RPC ; configuration et suppression.
- Les processus lancés (et leurs descendants) sont arrêtés à l'arrêt du serveur et à la fermeture de
  Sulfur.

Limites : pas de flux SSE ouvert par le serveur (GET répond 405), donc pas de notifications
spontanées (`listChanged`), ni d'abonnement aux ressources ; pas d'autorisation OAuth.
