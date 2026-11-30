export default {
  mcp: {
    name: 'MCP',
    description: 'Serveurs MCP simulés, pilotage de Sulfur par une IA et client MCP (HTTP Streamable)',
    emptyHint:
      'Ajoutez un serveur simulé pour tester un client ou un agent IA, ou un client pour interroger un serveur MCP. Le pilotage de Sulfur par une IA se règle dans Paramètres → Pilotage IA.',
    roles: {
      server: 'Serveur simulé'
    },
    endpoint: {
      running: 'En marche · {count} requête(s) · {sessions} session(s)',
      host: "Interface d'écoute",
      port: 'Port (TCP)',
      path: 'Chemin',
      token: 'Jeton (Bearer)',
      noToken: 'Aucun : accès libre',
      generateToken: 'Générer un jeton',
      hint: "Transport HTTP Streamable (réponses JSON). Les requêtes venant d'une page web d'une autre origine que localhost sont refusées. Pour une écoute hors de ce poste, définissez un jeton."
    },
    activity: {
      sessions: 'Sessions ({count})',
      client: 'Client',
      version: 'Protocole',
      requests: 'Requêtes',
      last: 'Dernière',
      noSession: 'Aucune session ouverte.',
      stopped: 'Serveur arrêté.',
      log: 'Journal',
      clear: 'Vider le journal',
      empty: 'Aucun événement.'
    },
    server: {
      title: 'Serveur MCP simulé'
    },
    info: {
      title: 'Identité du serveur',
      name: 'Nom (serverInfo)',
      version: 'Version',
      instructions: 'Instructions',
      instructionsHint: "Texte facultatif renvoyé au client à l'initialisation"
    },
    catalog: {
      heading: 'Catalogue',
      tools: 'Outils ({count})',
      resources: 'Ressources ({count})',
      prompts: 'Prompts ({count})',
      empty: 'Aucun élément.',
      hint: 'Les réponses sont des gabarits : {{zone}} est remplacé par l’argument « zone », {{args}} par tous les arguments en JSON. Les modifications s’appliquent aussitôt au serveur en marche.',
      toolName: "Nom de l'outil",
      title: 'Titre',
      description: 'Description',
      inputSchema: "Schéma d'entrée (JSON Schema)",
      responseType: 'Réponse',
      responseTypes: {
        text: 'Texte',
        json: 'JSON (structuredContent)',
        error: "Erreur d'exécution (isError)"
      },
      response: 'Contenu de la réponse',
      calls: '{count} appel(s) depuis le démarrage',
      uri: 'URI',
      mimeType: 'Type MIME',
      content: 'Contenu',
      arguments: 'Arguments (séparés par des virgules)',
      promptText: 'Texte du message'
    },
    client: {
      title: 'Client MCP',
      connectedTo: 'Connecté · {server} · {version}',
      url: 'Adresse du serveur (HTTP Streamable)',
      local: 'Serveur local…',
      controlServer: 'Pilotage de Sulfur',
      localHint: 'Se connecter à un serveur MCP démarré dans Sulfur',
      timeout: "Délai d'attente (ms)",
      explorer: 'Explorateur',
      select: {
        tools: 'Outil',
        resources: 'Ressource',
        prompts: 'Prompt'
      },
      arguments: 'Arguments (JSON)',
      execute: {
        tools: "Appeler l'outil",
        resources: 'Lire la ressource',
        prompts: 'Obtenir le prompt'
      },
      result: 'Résultat',
      toolError: "Résultat en erreur (isError) : l'outil signale un échec",
      nothing: "Le serveur n'annonce aucun élément de ce type.",
      invalidArgs: 'Arguments JSON invalides : {message}',
      history: 'Échanges ({count})',
      clearHistory: "Vider l'historique",
      noHistory: 'Aucun échange.'
    },
    log: {
      started: 'Serveur démarré : {url}',
      stopped: 'Serveur arrêté',
      socketError: 'Erreur réseau : {message}',
      originRejected: 'Requête refusée : origine {origin} non locale',
      unauthorized: 'Requête refusée de {address} : jeton absent ou incorrect',
      parseError: 'Requête refusée : JSON invalide',
      notification: 'Notification {method}',
      sessionOpened: 'Session {session} ouverte par {client} (protocole {version})',
      sessionClosed: 'Session {session} fermée par le client',
      requestError: '{method} : {message}',
      catalogUpdated: 'Catalogue mis à jour',
      faultCut: 'Connexion coupée sur {method} (défaut injecté)',
      faultNoResponse: 'Pas de réponse à {method} (défaut injecté)',
      faultStatus: 'HTTP {status} renvoyé à {method} (défaut injecté)',
      faultException: 'Erreur JSON-RPC {code} renvoyée à {method} (défaut injecté)',
      faultInjected: 'Défaut {id} injecté : {type} dans {module}',
      faultsCleared: 'Défaut(s) retiré(s) : {ids}'
    },
    errors: {
      invalidPort: 'Port invalide (1 à 65535)',
      portPrivileged: 'Le port {port} nécessite des droits administrateur : choisissez un port ≥ 1024',
      portInUse: 'Le port {port} est déjà utilisé',
      invalidToolName: "Nom d'outil invalide : « {name} » (lettres, chiffres, _ . -, 128 caractères au plus)",
      duplicateTool: 'Outil en double : {name}',
      invalidResponseType: 'Type de réponse invalide',
      invalidSchema: "Schéma d'entrée de {tool} invalide : {message}",
      schemaNotObject: "Le schéma d'entrée de {tool} doit être de type « object »",
      invalidJsonResponse: "La réponse de l'outil n'est pas du JSON valide : {message}",
      emptyUri: "L'URI d'une ressource est vide",
      duplicateResource: 'Ressource en double : {uri}',
      emptyPromptName: "Le nom d'un prompt est vide",
      duplicatePrompt: 'Prompt en double : {name}',
      unknownModule: 'Module inconnu ou sans points : {id}',
      noKeys: 'Indiquez au moins une clé de point',
      tooManyKeys: 'Au plus {max} points par lecture',
      writeDisabled: "L'écriture des points n'est pas autorisée sur ce serveur",
      invalidUrl: 'Adresse invalide : {url}',
      alreadyConnected: 'Le client est déjà connecté',
      httpStatus: 'Réponse HTTP {status} : {text}',
      invalidReply: 'Réponse du serveur illisible ou sans réponse JSON-RPC',
      rpc: 'Erreur JSON-RPC {code} : {message}',
      timeout: "Pas de réponse dans le délai d'attente ({timeout} ms)",
      sessionExpired: 'Session expirée ou fermée par le serveur : reconnectez-vous',
      unsupportedVersion: 'Version du protocole non prise en charge : {version}',
      faultsDisabled: "L'injection de défauts n'est pas autorisée sur ce serveur",
      tooManyFaults: 'Au plus {max} défauts actifs',
      unsupportedFault: 'Défaut « {type} » non pris en charge par {module} (possibles : {types})',
      invalidFaultCode: 'Code {code} invalide pour ce défaut (possibles : {codes})',
      invalidDelay: 'Indiquez un délai positif en millisecondes (params.ms)',
      faultWithoutPoints: 'Le défaut {type} ne peut pas viser des points précis',
      pointOutsideModule: 'Le point {key} n’appartient pas au module {module}',
      invalidDuration: 'Durée invalide (0 à {max} s)',
      unknownFault: 'Défaut inconnu : {id}'
    }
  }
}
