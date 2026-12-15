/** Textes communs de l'application (français, langue de référence). */
export default {
  app: {
    tagline: 'Simulateur modulaire',
    groups: {
      tools: 'Outils',
      automation: 'Automatismes industriels',
      it: 'Informatique et supervision',
      mcp: 'MCP'
    },
    noModule: 'Aucun module chargé',
    moduleError: "Cette page n'a pas pu être affichée.",
    resetModuleConfig: 'Rétablir la configuration par défaut du module',
    retry: 'Réessayer',
    updateAvailable: 'Mise à jour disponible : v{version}',
    updateReady: 'Mise à jour prête : v{version}',
    search: 'Rechercher…',
    searchPlaceholder: 'Aller à un module ou une page…',
    noResult: 'Aucun résultat pour « {query} »',
    paletteKeys: {
      navigate: 'naviguer',
      open: 'ouvrir',
      close: 'fermer'
    },
    activity: {
      sessions: 'En marche · {count} session(s)',
      running: 'En marche',
      client: 'Client connecté',
      active: 'Actif',
      stopped: 'Arrêté'
    },
    statusBar: {
      active: '{count} module(s) actif(s)',
      sessions: '{count} session(s)'
    }
  },
  errors: {
    unknownModule: 'Module inconnu : {id}',
    invalidLogLevel: 'Niveau de journal inconnu : {level}',
    unknownChannel: 'Fonction indisponible : {channel} (module désactivé ?)',
    externalBusy: 'Arrêtez les serveurs et clients de ces modules avant d’actualiser les modules externes : {modules}',
    modulePackage: 'Paquet de module refusé : {problem}',
    packageExpired: 'Ce paquet n’est plus en attente d’installation : choisissez-le à nouveau.',
    packageNotFound: 'Aucun paquet installé pour le module « {id} »',
    modulesBusy: 'Arrêtez les serveurs et clients de ces modules avant de les désactiver : {modules}',
    config: {
      notJson: "Le fichier n'est pas un JSON valide",
      notSulfur: "Le fichier n'est pas une configuration Sulfur",
      unsupportedVersion:
        "La version {version} du format de configuration n'est pas prise en charge par cette version de Sulfur",
      noModule: 'Le fichier ne contient aucune configuration pour les modules de cette version de Sulfur',
      busy: "Arrêtez les serveurs et déconnectez les clients avant d'importer une configuration",
      clearBusy: 'Arrêtez les serveurs et déconnectez les clients avant de supprimer la configuration',
      unknownModule: 'Module inconnu ou non configurable : {id}'
    }
  },
  aiControl: {
    errors: {
      noInstances: 'Module sans instances, inconnu ou désactivé : {module}',
      cannotStart: 'Le module {module} ne permet pas de démarrer ou d’arrêter ses instances depuis le pilotage',
      invalidSection: 'Nom de section invalide : {section}',
      notSwitchable: 'Ce module ne peut pas être activé ou désactivé : {module}',
      noUpdater: 'Service de mise à jour indisponible',
      cannotInstall:
        'Installation automatique impossible ici (application non installée, macOS ou paquet non pris en charge)',
      notDownloaded: 'Aucune mise à jour téléchargée : vérifiez puis téléchargez-la d’abord',
      noSimulator: 'Le simulateur est désactivé : activez le module simulator',
      flowFormat: 'Flux n° {index} invalide : objet { id, name, nodes, wires } attendu',
      tooManyFlows: 'Au plus {flows} flux et {nodes} nœuds par flux',
      duplicateId: 'Identifiant en double : {id}',
      unknownNodeType: 'Type de nœud inconnu : {type} (voir list_flow_nodes)',
      unknownFlowFault: 'Le nœud {node} désigne un défaut absent de la table des défauts : {fault}',
      flowCode:
        'Nœud fonction {node} : le pilotage n’autorise pas l’IA à écrire du code (réglage « Nœuds fonction » du pilotage IA)',
      badWire: 'Fil invalide dans le flux {flow} : {source} → {target} (sortie {port})',
      invalidFault: 'Défaut n° {index} invalide : module et type attendus, points du même module'
    }
  },
  modules: {
    problems: {
      invalid: 'manifeste invalide : champ « {field} » absent ou incorrect',
      reservedId: 'l’identifiant « {id} » est réservé par Sulfur',
      duplicateId: 'un autre module utilise déjà l’identifiant « {id} »',
      apiMajor: 'écrit pour l’API des modules {required}, incompatible avec l’API {current} de cette version de Sulfur',
      apiTooNew:
        'demande l’API des modules {required} ; cette version de Sulfur fournit la {current} : mettre Sulfur à jour',
      appTooOld: 'demande Sulfur {required} ou plus récent (version actuelle : {current}) : mettre Sulfur à jour',
      unreadable: 'paquet illisible : {file} absent ou invalide ({message})',
      mismatch: 'le code du paquet ne correspond pas à son module.json ({file})',
      loadFailed: 'le code du module n’a pas pu être chargé : {message}',
      activateFailed: 'le module n’a pas pu démarrer : {message}',
      rendererFailed: 'l’interface du module n’a pas pu être chargée : {message}',
      archive: 'archive invalide : {message}',
      missingFile: 'fichier « {file} » absent du paquet'
    }
  },
  logs: {
    activated: 'Module démarré (version {version})',
    deactivated: 'Module arrêté',
    started: 'Journal activé (niveau {level})'
  },
  home: {
    name: 'Vue d’ensemble',
    description: 'Ce qui tourne en ce moment : serveurs, clients, sessions et points d’accès',
    headline: 'Simulateur modulaire de protocoles industriels et informatiques',
    intro:
      "Sulfur simule les serveurs et les clients des protocoles de l'automatisme et de la supervision : OPC UA, Modbus, Siemens S7, MQTT, SNMP, HTTP, NTP, Syslog… Testez des équipements, des logiciels de supervision et des intégrations sans l'installation réelle, et reproduisez les pannes à la demande.",
    steps: {
      start: {
        title: 'Créer et démarrer',
        text: 'Ouvrez un protocole, ajoutez autant de serveurs simulés et de clients que nécessaire, puis démarrez-les.'
      },
      simulate: {
        title: 'Simuler',
        text: 'Injectez des défauts (délai, coupure, codes d’erreur) et créez des flux de nœuds qui pilotent les valeurs.'
      },
      record: {
        title: 'Enregistrer',
        text: 'Suivez les valeurs de tous les modules sur des courbes et exportez-les en CSV.'
      },
      save: {
        title: 'Enregistrer et partager',
        text: 'Les réglages sont enregistrés automatiquement ; exportez-les en JSON pour partager un banc de test.'
      },
      modules: {
        title: 'Choisir les modules',
        text: 'Activez ou désactivez des modules, par groupe ou un par un, et installez des modules externes.'
      }
    },
    groups: {
      tools: 'Travaillent sur les points de données de tous les modules de protocole.',
      automation: 'Protocoles industriels et automates.',
      it: 'Services réseau, messagerie et supervision.',
      mcp: 'Serveurs MCP simulés, client MCP et serveurs MCP installés sur la machine.'
    },
    stats: {
      active: 'Modules actifs',
      activeOf: 'sur {count} · {instances} instance(s) créée(s)',
      servers: 'Serveurs en marche',
      serversHint: '{count} session(s) cliente(s)',
      clients: 'Clients connectés',
      clientsHint: 'Vers des serveurs ou des équipements',
      tools: 'Outils actifs',
      toolsHint: 'Simulateur, courbes, terminal série…'
    },
    activeTitle: 'En marche',
    activeEmpty:
      'Aucun serveur ni client pour l’instant. Ouvrez un module, ajoutez-y un serveur ou un client et démarrez-le : il apparaîtra ici avec son point d’accès.',
    activeStopped:
      '{count} instance(s) créée(s), aucune en marche. Démarrez un serveur ou connectez un client : il apparaîtra ici avec son point d’accès.',
    columns: {
      module: 'Module · instance',
      endpoint: 'Point d’accès',
      activity: 'Activité'
    },
    open: 'Ouvrir {name}',
    target: 'Cible du client',
    running: '{count} en marche',
    instances: '{count} instance(s)',
    stopAll: 'Tout arrêter',
    stopAllHint: 'Arrêter les {count} instance(s) en marche de tous les modules',
    stopModule: 'Arrêter les instances de {name}',
    extends: 'Complète {names}',
    statusTitle: 'État des modules',
    version: 'Sulfur {version} · SDK des modules {sdk}',
    license: 'Licence Apache 2.0 — © 2026 Maxime MALLET',
    repository: 'Code source et documentation'
  },
  info: {
    name: 'Informations',
    description: 'Adresses IP et informations système du PC',
    system: 'Système',
    hostname: 'Nom du PC',
    os: "Système d'exploitation",
    appVersion: 'Version de Sulfur',
    runtime: 'Electron / Node',
    ips: 'Adresses IP du PC',
    noIp: 'Aucune adresse IPv4 externe (PC hors réseau ?)',
    interfaces: 'Interfaces réseau',
    showInternal: 'Afficher les interfaces internes',
    internal: 'interne',
    adapters: {
      edit: 'Modifier',
      editTitle: 'Paramètres de {name}',
      needsAdmin: 'Lancez Sulfur en administrateur pour modifier les paramètres des cartes réseau.',
      states: {
        Up: 'Connectée',
        Disconnected: 'Câble débranché',
        Disabled: 'Désactivée'
      },
      dhcp: 'DHCP',
      static: 'Adresse fixe',
      gateway: 'Passerelle',
      dns: 'DNS',
      enabled: 'Carte activée',
      disabledHint:
        'Une carte désactivée n’a plus de configuration IP ; ses paramètres sont conservés et reprennent à sa réactivation.',
      ipv4: 'Adresse IPv4',
      modes: {
        dhcp: 'Automatique (DHCP)',
        static: 'Adresses fixes'
      },
      address: 'Adresse IP',
      mask: 'Masque',
      addAddress: 'Ajouter une adresse',
      removeAddress: 'Retirer cette adresse',
      dnsModes: {
        auto: 'Automatique',
        manual: 'Manuel'
      },
      dnsServers: 'Serveurs DNS',
      dnsPlaceholder: 'ex. 192.168.0.1, 8.8.8.8',
      noDnsHint: 'Sans DHCP, aucun serveur DNS n’est reçu automatiquement : saisissez-les au besoin.',
      warning: 'Appliquer peut couper les connexions en cours sur cette carte, y compris un accès à distance.',
      apply: 'Appliquer',
      confirm: 'Confirmer ?',
      cancel: 'Annuler',
      applied: 'Paramètres de {name} appliqués.'
    },
    errors: {
      notSupported: 'La modification des cartes réseau n’est disponible que sous Windows',
      notElevated: 'Droits administrateur requis : relancez Sulfur en administrateur',
      unknownAdapter: 'Carte réseau inconnue : {name}',
      invalidAddress: 'Adresse IP invalide : {value}',
      invalidMask: 'Masque invalide : {value}',
      noAddress: 'Saisissez au moins une adresse IP',
      duplicateAddress: 'Adresse en double : {value}',
      invalidGateway: 'Passerelle invalide : {value}',
      gatewayOutside: 'La passerelle {value} n’est dans le sous-réseau d’aucune adresse de la carte',
      invalidDns: 'Serveur DNS invalide : {value}',
      applyFailed: 'Windows a refusé la modification : {message}',
      powershell: 'Échec de PowerShell : {message}',
      timeout: 'PowerShell ne répond pas'
    }
  },
  'mcp-servers': {
    name: 'Serveurs MCP',
    description: 'Serveurs MCP installés sur la machine : lancement, arrêt et test de leurs outils'
  },
  mcpServers: {
    add: 'Ajouter un serveur',
    list: 'Serveurs installés ({count})',
    empty: 'Aucun serveur. Ajoutez-en un, ou importez ceux déclarés dans vos clients IA.',
    hint: 'Sulfur lance les serveurs stdio (et les serveurs HTTP à commande de lancement) et les arrête avec lui. Chaque serveur a sa page dans la section MCP.',
    open: 'Ouvrir la page du serveur',
    remove: 'Supprimer',
    confirmRemove: 'Confirmer la suppression',
    columns: {
      server: 'Serveur',
      target: 'Commande ou adresse',
      tools: 'Outils',
      actions: 'Actions'
    },
    transports: {
      stdio: 'stdio (commande locale)',
      http: 'HTTP Streamable'
    },
    states: {
      running: 'En marche',
      starting: 'Démarrage…',
      stopped: 'Arrêté',
      error: 'En erreur'
    },
    form: {
      name: 'Nom',
      transport: 'Transport',
      timeout: "Délai d'attente (ms)",
      url: 'Adresse du serveur',
      token: 'Jeton (Bearer)',
      noToken: 'Aucun',
      launch: 'Lancer une commande avant de se connecter (le serveur est arrêté avec Sulfur)',
      command: 'Commande (exécutable)',
      cwd: 'Dossier de travail',
      cwdDefault: 'Par défaut : celui de Sulfur',
      args: 'Arguments (un par ligne)',
      env: 'Variables d’environnement (NOM=valeur, une par ligne)',
      commandHint:
        'Chemin d’un exécutable (.exe), ou commande du PATH comme npx, uvx ou node. Les arguments sont passés tels quels, sans guillemets.',
      autoStart: 'Démarrer au lancement de Sulfur',
      save: 'Enregistrer',
      add: 'Ajouter',
      cancel: 'Annuler'
    },
    import: {
      open: 'Importer',
      title: 'Importer depuis les clients IA',
      hint: 'Serveurs déclarés dans Claude Code, Claude Desktop, Cursor et VS Code sur cette machine. Leur configuration est copiée dans Sulfur ; les fichiers des clients ne sont pas modifiés.',
      none: 'Aucun serveur MCP trouvé dans les clients IA de cette machine.',
      already: 'déjà importé',
      import: 'Importer ({count})',
      search: 'Rechercher de nouveau'
    },
    server: {
      missing: 'Ce serveur n’existe plus.',
      restart: 'Redémarrer',
      serverInfo: 'Serveur annoncé',
      protocol: 'Protocole',
      pid: 'Processus (PID)',
      since: 'Démarré à',
      config: 'Configuration',
      restartToApply: 'Le serveur est en marche : redémarrez-le pour appliquer les modifications.',
      removeWarning: 'Le serveur sera arrêté et sa configuration supprimée.',
      log: 'Journal du serveur',
      clearLog: 'Vider le journal',
      emptyLog: 'Aucun événement. La sortie d’erreur du serveur s’affiche ici.'
    },
    log: {
      starting: 'Démarrage : {target}',
      started: 'Connecté à {server} · {tools} outil(s)',
      stopped: 'Serveur arrêté',
      exited: 'Le processus du serveur s’est arrêté (code {code})',
      notification: 'Notification {method}'
    },
    errors: {
      emptyName: 'Donnez un nom au serveur',
      duplicateName: 'Un serveur s’appelle déjà « {name} »',
      noCommand: 'Indiquez la commande qui lance le serveur',
      invalidUrl: 'Adresse invalide : {url}',
      unknown: 'Serveur MCP inconnu : {id}',
      alreadyStarted: 'Le serveur est déjà démarré',
      notStarted: "Le serveur n'est pas démarré"
    }
  },
  settings: {
    name: 'Paramètres',
    description: 'Langue, apparence, modules, configurations et mises à jour',
    tabs: {
      general: 'Général',
      modules: 'Modules',
      aiControl: 'Pilotage IA',
      updates: 'Mises à jour'
    },
    preferences: 'Préférences',
    language: 'Langue',
    languageHint: "S'applique à toute l'interface ainsi qu'aux messages des serveurs et clients.",
    theme: 'Thème',
    themeHint: "Par défaut, le thème suit le réglage du système d'exploitation.",
    startPage: 'Page de démarrage',
    startPageHint:
      'Page affichée au lancement de Sulfur. Chaque module retient aussi son dernier onglet (serveur ou client).',
    lastPage: 'Dernière page affichée',
    modules: 'Modules',
    moduleSwitch: {
      title: 'Modules activés',
      hint: "Un module désactivé disparaît de la barre latérale, n'est plus chargé au démarrage et garde ses réglages. Un module en marche ne peut pas être désactivé : arrêtez d'abord ses serveurs et clients.",
      summary: '{enabled} module(s) activé(s) sur {total}',
      running: '{count} en marche',
      filter: 'Filtrer les modules',
      show: 'Afficher',
      filters: {
        all: 'Tous',
        on: 'Activés',
        off: 'Désactivés'
      },
      noMatch: 'Aucun module ne correspond à ce filtre.',
      disabled: 'Désactivé',
      locked: 'En marche : arrêtez ses serveurs et clients pour le désactiver',
      extends: 'Complète {modules}',
      enableAll: 'Tout activer',
      disableAll: 'Tout désactiver',
      enable: 'Activer',
      disable: 'Désactiver',
      enableGroup: 'Activer tous les modules du groupe {group}',
      disableGroup: 'Désactiver tous les modules du groupe {group} (sauf ceux en marche)',
      additional: 'Additionnel',
      rejected: 'Modules non chargés ({count})',
      logs: {
        title: 'Journal',
        hint: "Journal de chaque module dans un fichier : Infos enregistre l'activité du module (connexions, requêtes, erreurs), Débogage y ajoute chaque action appelée et chaque événement. Mots de passe et clés sont masqués ; un fichier de plus de 5 Mo est archivé (deux archives conservées).",
        option: 'Journal : {level}',
        levels: { off: 'Désactivé', info: 'Infos', debug: 'Débogage' },
        label: 'Journal du module {name}',
        open: 'Ouvrir le journal',
        clear: 'Effacer le journal',
        folder: 'Dossier des journaux :',
        openFolder: 'Ouvrir',
        active: '{count} journal(aux) actif(s)'
      },
      api: 'Modules acceptés : SDK {min} à {max}'
    },
    externalModules: {
      title: 'Modules externes',
      sdk: {
        label: 'SDK des modules accepté',
        hint: 'Les paquets construits avec @azerxim/sulfur-sdk {major}.x, jusqu’à la version {max}, sont acceptés. Un paquet construit avec un SDK plus récent est refusé : mettez Sulfur à jour.'
      },
      hint: 'Développés avec le SDK de Sulfur, installés depuis un paquet .sulfur-module ou copiés dans le dossier des paquets ; pris en compte avec Actualiser ou au prochain démarrage.',
      enable: 'Charger les modules externes',
      warning:
        'Les paquets ne sont pas signés : un module externe s’exécute avec les droits de Sulfur. N’installez que vos propres modules ou ceux d’une source de confiance.',
      folder: 'Dossier des paquets :',
      open: 'Ouvrir',
      reload: 'Actualiser',
      reloadHint:
        'Relire les paquets (ajoutés, mis à jour ou retirés) sans redémarrer Sulfur ; l’interface est rechargée',
      reloadNeeded: 'Actualisez les modules externes pour appliquer ce choix.',
      install: 'Installer un paquet…',
      installTitle: 'Installer un paquet de module',
      packageFiles: 'Paquet de module Sulfur',
      installed: 'Paquets installés',
      none: 'Aucun paquet installé.',
      notLoaded: 'Non chargé',
      loadedBadge: 'Chargé',
      unknownAuthor: 'auteur non indiqué',
      by: 'par {author}',
      extends: 'complète {modules}',
      remove: 'Supprimer',
      confirmRemove: 'Supprimer {name}',
      cancel: 'Annuler',
      installedOk: '{name} {version} installé. Cochez Charger les modules externes, puis Actualiser, pour l’utiliser.',
      removedOk: '{name} supprimé.',
      confirm: {
        title: 'Installer {name} ?',
        id: 'Identifiant',
        version: 'Version',
        author: 'Auteur',
        extends: 'Complète',
        content: 'Contenu',
        files: '{count} fichier(s), {size}',
        current: 'Version installée',
        warning:
          'Ce paquet n’est pas signé et Sulfur ne peut pas vérifier sa provenance. Une fois chargé, son code s’exécute avec les droits de Sulfur (fichiers, réseau). Ne l’installez que si vous l’avez écrit vous-même ou si vous faites confiance à son auteur.',
        install: 'Installer',
        update: 'Mettre à jour vers la {version}',
        replace: 'Remplacer la version {version}'
      }
    },
    pages: 'Application',
    themes: {
      dark: 'Sombre',
      light: 'Clair',
      system: 'Système'
    },
    themeDescriptions: {
      dark: 'Interface sombre',
      light: 'Interface claire',
      system: "Suit le réglage du système d'exploitation (par défaut)"
    },
    configurations: {
      title: 'Configurations',
      hint: 'Les réglages des modules sont enregistrés automatiquement. Exportez-les dans un fichier JSON pour partager un banc de test, ou importez-en un (serveurs arrêtés et clients déconnectés).',
      export: 'Exporter…',
      import: 'Importer…',
      clear: 'Tout supprimer…',
      clearConfirm: 'Supprimer définitivement',
      cancel: 'Annuler',
      clearWarning:
        'Les réglages de tous les modules seront supprimés et remplacés par les valeurs par défaut, y compris les configurations conservées des modules non installés. Exportez-les d’abord pour les garder.',
      cleared: 'Configuration de tous les modules supprimée',
      clearedKept: 'Configurations conservées supprimées : {modules}',
      exportTitle: 'Exporter la configuration de Sulfur',
      importTitle: 'Importer une configuration Sulfur',
      exported: 'Configuration exportée dans {path}',
      imported: 'Configuration importée depuis {path}',
      exportedKept: 'Le fichier contient aussi les configurations conservées des modules non installés : {modules}',
      kept: 'Configurations conservées pour les modules non installés, appliquées quand ils seront installés et chargés : {modules}',
      ignored: 'Sections ignorées (identifiant invalide ou réservé, contenu incorrect) : {modules}'
    },
    aiControl: {
      title: 'Serveur MCP de pilotage',
      running: 'En marche · {requests} requête(s) · {sessions} session(s)',
      stopped: 'Arrêté',
      enabled: 'Pilotage par une IA',
      enabledHint:
        'Serveur MCP (Model Context Protocol, HTTP Streamable) qui permet à une IA comme Claude de lire et d’écrire les points de données des modules actifs et d’y injecter des défauts. Relancé au démarrage de Sulfur.',
      address: "Adresse d'écoute",
      addressHint: 'Interface, port et chemin. Le serveur redémarre si vous les modifiez en marche.',
      host: "Interface d'écoute",
      port: 'Port (TCP)',
      path: 'Chemin',
      token: 'Jeton (Bearer)',
      tokenHint: 'Exigé des clients s’il est défini. Indispensable si le serveur écoute au-delà de ce poste.',
      noToken: 'Aucun : accès libre en local',
      generateToken: 'Générer un jeton',
      allowWrite: 'Écriture des points',
      allowWriteHint: 'Outil write_point : l’IA peut modifier les valeurs des points modifiables.',
      allowFaults: 'Injection de défauts',
      allowFaultsHint:
        'Outils inject_fault, list_faults et clear_faults : l’IA peut provoquer délais, coupures et erreurs dans les modules. Ils s’ajoutent à ceux du simulateur et sont retirés à l’arrêt du serveur.',
      allowManage: 'Gestion des instances et de la configuration',
      allowManageHint:
        'Outils list_instances, create_instance, set_instance_config, start_instance, stop_instance, remove_instance, export_config et import_config : l’IA peut créer, régler, démarrer et arrêter les serveurs et clients des modules, et remplacer toute la configuration.',
      allowAdmin: 'Modules et mises à jour',
      allowAdminHint:
        'Outils list_all_modules, set_module_enabled et check_update, download_update, install_update : l’IA peut activer ou désactiver des modules et installer une mise à jour (Sulfur redémarre).',
      allowFlows: 'Flux du simulateur',
      allowFlowsHint:
        'Outils list_flow_nodes, get_flows, set_flows, deploy_flows, stop_flows, restart_flows, trigger_flow_node et get_flow_debug : l’IA peut modifier, déployer et piloter les flux du simulateur, et sa table des défauts.',
      allowFlowCode: 'Nœuds fonction',
      allowFlowCodeHint:
        'L’IA peut ajouter ou modifier des nœuds fonction. Leur code JavaScript s’exécute dans Sulfur sans réelle isolation : n’activez ce réglage que pour une IA de confiance.',
      securityHint:
        "Les requêtes d'une page web dont l'origine n'est pas locale sont refusées. Le jeton n'est pas inclus dans l'export des configurations.",
      connectTitle: 'Connecter un client IA',
      claudeCode: 'Claude Code',
      jsonConfig: 'Autres clients (configuration JSON)',
      connectHint:
        'Activez le pilotage, puis ajoutez le serveur à votre client IA. Le jeton éventuel est inclus : ne partagez pas ces lignes.',
      faultsTitle: 'Défauts injectés par l’IA ({count})',
      fault: 'Défaut',
      module: 'Module',
      details: 'Réglages et points',
      until: 'Fin',
      untilCleared: 'jusqu’au retrait',
      clearFault: 'Retirer ce défaut',
      clearAll: 'Tout retirer',
      noFault: 'Aucun défaut injecté.',
      scopeTitle: 'Accès donné à l’IA',
      faultTypes: 'Défauts possibles',
      points: 'Points',
      noModule: 'Aucun module actif ne publie de points.',
      log: 'Journal',
      clearLog: 'Vider le journal',
      emptyLog: 'Aucun événement.'
    },
    updates: {
      title: 'Mises à jour',
      hint: 'Les nouvelles versions sont publiées sous forme de releases GitHub.',
      autoCheck: 'Rechercher automatiquement les mises à jour',
      autoCheckHint: 'Au démarrage, puis toutes les 6 heures.',
      current: 'Version installée : v{version}',
      unsupported: "Les mises à jour ne sont disponibles que dans l'application installée.",
      check: 'Rechercher maintenant',
      checking: 'Recherche des mises à jour…',
      upToDate: 'Sulfur est à jour',
      checkedAt: 'Version {version} · dernière vérification : {time}',
      errorTitle: 'La recherche des mises à jour a échoué',
      source: 'Source',
      openReleases: 'Releases GitHub',
      available: 'La version {version} est disponible.',
      download: 'Télécharger et installer',
      openDownload: 'Ouvrir la page de téléchargement',
      macHint: "Sous macOS, téléchargez la nouvelle version depuis la page de la release et remplacez l'application.",
      releaseNotes: 'Notes de version',
      downloadingTitle: 'Téléchargement de la version {version}…',
      downloadingHint: 'Vous pouvez continuer à utiliser Sulfur pendant le téléchargement.',
      downloaded: 'La version {version} est prête à être installée.',
      downloadedHint: 'Sinon, elle sera installée à la fermeture de Sulfur.',
      install: 'Redémarrer et installer',
      notes: {
        title: 'Notes de version',
        versions: 'Versions',
        refresh: 'Actualiser',
        loading: 'Lecture des releases GitHub…',
        empty: 'Aucune release publiée.',
        installed: 'Installée',
        newer: 'Nouvelle',
        github: 'Ouvrir la release sur GitHub',
        unreachable: 'Les releases GitHub n’ont pas pu être lues : {message}',
        rateLimited: 'GitHub limite temporairement les requêtes : réessayez plus tard.'
      }
    }
  }
}
