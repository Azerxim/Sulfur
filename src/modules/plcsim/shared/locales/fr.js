export default {
  plcsim: {
    name: 'PLCSim Advanced',
    description: 'Automates virtuels S7-1500 de S7-PLCSIM Advanced (Windows)',
    windowsOnly:
      "S7-PLCSIM Advanced ne fonctionne que sous Windows : son API est une bibliothèque Windows native (.NET Framework et C++), que Linux et macOS ne peuvent pas charger, même avec les DLL. Ce module n'est donc pas disponible sur ce système. Le module Siemens S7 peut joindre une instance PLCSim Advanced d'un autre PC par le réseau (PUT/GET).",
    tabs: {
      config: 'Configuration',
      variables: 'Variables',
      bulk: 'Bulk'
    },
    connection: {
      openCount: '{count} Runtime Manager(s) connecté(s) · API {version}',
      failed: 'Échec',
      autoConnectShort: 'Au démarrage',
      removeRemote: 'Retirer ce PC distant',
      addRemote: 'Ajouter un PC distant',
      instanceCount: 'Instances',
      title: 'API Simulation Runtime',
      connected: 'Connecté · API {version}',
      loading: "Chargement de l'API…",
      apiPath: "Dossier de l'API ou DLL (Siemens.Simatic.Simulation.Runtime.Api)",
      auto: 'Automatique : version la plus récente dans {path}',
      autoConnect: 'Se connecter au démarrage de Sulfur',
      mode: 'Runtime Manager',
      modes: {
        local: 'Ce PC',
        remote: 'PC distant'
      },
      remoteHost: 'PC distant (adresse IP ou nom)',
      remotePort: 'Port',
      remoteComputer: 'PC distant',
      remoteVersion: 'Runtime Manager {version}',
      remoteHint:
        'Sur le PC distant, ouvrez le port du Runtime Manager dans le panneau de contrôle de PLCSIM Advanced (« Runtime Manager Port », {port} par défaut) et autorisez-le dans son pare-feu. Les instances listées et pilotées sont alors celles du PC distant.',
      noApi:
        "S7-PLCSIM Advanced n'est pas installé sur ce PC : indiquez le dossier qui contient les DLL de l'API (Siemens.Simatic.Simulation.Runtime.Api.x64.dll), copiées depuis le dossier API d'un PC où il est installé ({path}\\<version>). Utilisez la même version que le PC distant.",
      dll: 'DLL',
      runtime: 'Runtime Manager',
      runtimeAvailable: 'Disponible',
      runtimeMissing: 'Indisponible : démarrez S7-PLCSIM Advanced (ou son Runtime Manager)',
      networkMode: 'Mode réseau',
      storage: 'Stockage des instances',
      hint: "S7-PLCSIM Advanced doit être installé avec une licence valide. L'API est chargée par Windows PowerShell 5.1 (.NET Framework), lancé en arrière-plan.",
      softbusHint:
        'En mode Softbus, les instances ne sont joignables que par TIA Portal sur ce PC. Pour les joindre avec le client Siemens S7 (PUT/GET), passez PLCSIM Advanced en mode TCP/IP dans son panneau de contrôle.'
    },
    networkModes: {
      Softbus: 'Softbus (local)',
      TCPIPSingleAdapter: 'TCP/IP (une carte réseau)',
      TCPIPMultipleAdapter: 'TCP/IP (plusieurs cartes réseau)',
      UnknownState: 'Inconnu'
    },
    instances: {
      remotePc: 'PC distant',
      pc: 'PC',
      title: 'Instances ({count})',
      notConnected: "Connectez-vous à l'API pour lister les automates virtuels.",
      cpu: 'CPU',
      ip: 'Adresses IP',
      actions: 'Actions',
      confirm: 'Confirmer ?',
      none: 'Aucune instance enregistrée. Créez-en une ci-dessous, puis chargez-y un projet depuis TIA Portal.',
      newName: 'Nouvelle instance',
      cpuType: 'Type de CPU',
      create: 'Créer',
      hint: "Une nouvelle instance est vide : une fois sous tension, chargez-y le programme depuis TIA Portal (interface PLCSIM Advanced). Cliquez sur une ligne pour choisir l'instance dont les variables sont affichées ci-dessous.",
      ipTitle: 'Adresse IP de {name}',
      interface: 'Interface',
      address: 'Adresse IP',
      mask: 'Masque de sous-réseau',
      gateway: 'Passerelle',
      ipNeedsPower: "Mettez d'abord l'instance sous tension",
      applyIp: 'Appliquer'
    },
    states: {
      Off: 'Hors tension',
      Booting: 'Démarrage',
      Stop: 'STOP',
      Startup: 'Mise en route',
      Run: 'RUN',
      Freeze: 'Figée',
      ShuttingDown: 'Arrêt en cours',
      Hold: 'Attente',
      InvalidOperatingState: 'État invalide'
    },
    operations: {
      powerOn: 'Mettre sous tension',
      powerOff: 'Mettre hors tension',
      run: 'RUN',
      stop: 'STOP',
      memoryReset: 'Effacement général',
      unregister: 'Supprimer'
    },
    variables: {
      loaded: '{count} variables dans la table',
      loadedTruncated: '{count} variables dans la table (tableaux tronqués)',
      views: {
        list: 'Liste',
        tree: 'Arborescence'
      },
      title: 'Variables de {name}',
      titleNone: 'Variables',
      noInstance: 'Choisissez une instance sous tension pour lire ses variables.',
      address: 'Adresse (entrées, sorties, mémentos)',
      label: 'Libellé',
      labelPlaceholder: 'Facultatif',
      watch: 'Surveiller',
      addressHint:
        "Écrire les entrées (I) de l'automate virtuel simule le procédé. Les blocs de données sont accessibles par le nom de leurs variables, depuis la table des variables.",
      load: 'Lire la table des variables',
      reload: 'Relire la table des variables',
      hmiOnly: 'Uniquement les variables accessibles depuis IHM',
      filter: 'Filtrer par nom',
      needsPower: "La table des variables se lit une fois l'instance sous tension.",
      location: 'Emplacement',
      truncated: '{count} premières variables sur {total} : affinez le filtre.',
      empty: "Aucune variable : chargez un programme depuis TIA Portal dans l'instance."
    },
    bulk: {
      sources: {
        regex: 'Expression régulière',
        csv: 'Fichier CSV'
      },
      csv: {
        import: 'Importer un CSV…',
        importTitle: 'Valeurs à écrire (CSV)',
        export: 'Exporter en CSV ({count})',
        exportTitle: 'Exporter les variables (CSV)',
        exported: '{count} variables exportées dans {path}',
        summary: '{rows} lignes · {known} à écrire · {unknown} inconnues',
        replace: 'Importer un autre CSV…',
        clear: 'Retirer le fichier',
        operation: 'Chaque variable du fichier reçoit la valeur indiquée sur sa ligne.',
        exportShort: 'Exporter en CSV',
        none: 'Importez un fichier CSV pour afficher les valeurs à écrire.',
        empty: 'Le fichier ne contient aucune ligne.',
        hint: 'Une ligne par variable : nom puis valeur (séparateur ; , ou tabulation). Avec un en-tête, les colonnes Name / Nom et Value / Valeur sont utilisées : un fichier exporté peut être modifié puis réimporté.',
        missingValue: 'Valeur manquante',
        unknownTag: 'Variable absente de la table'
      },
      title: 'Modifications groupées · {name}',
      titleNone: 'Modifications groupées',
      pattern: 'Expression régulière (nom des variables)',
      allTypes: 'Tous les types',
      caseSensitive: 'Respecter la casse',
      noPattern: 'Saisissez une expression régulière pour sélectionner des variables',
      matchCount: '{count} variables',
      clear: "Effacer l'expression",
      steps: {
        select: 'Variables',
        operation: 'Opération',
        preview: 'Aperçu'
      },
      operation: 'Opération',
      operations: {
        set: 'Écrire une valeur',
        toggle: 'Inverser (booléens)',
        add: 'Ajouter (numériques)'
      },
      delta: 'Valeur à ajouter',
      valuePlaceholder: 'Valeur, ex. 0, true, $1',
      deltaPlaceholder: 'Valeur à ajouter, ex. 1, -10, 0.5',
      ready:
        '{count} variables de {instance} seront modifiées. Les valeurs actuelles sont lues avant l’écriture : la modification peut être annulée.',
      armed: 'Cliquez de nouveau pour écrire {count} variables dans {instance} (Échap pour renoncer).',
      nothing: 'Aucune variable à modifier.',
      needsDelta: 'Saisissez un nombre à ajouter.',
      cancel: 'Renoncer',
      apply: 'Appliquer ({count})',
      confirm: 'Confirmer ({count}) ?',
      hints: {
        set: "La valeur peut reprendre les groupes capturés par l'expression : $1 à $99, $<nom> (groupe nommé), $& (correspondance entière), $$ (signe $). Les variables d'un type incompatible avec la valeur sont signalées en erreur.",
        toggle: 'Chaque variable booléenne prend la valeur inverse de sa valeur actuelle ; les autres sont ignorées.',
        add: 'La valeur (négative pour soustraire) est ajoutée à la valeur actuelle des variables numériques ; les entiers sont arrondis, les booléens et les chaînes ignorés.'
      },
      read: 'Lire les valeurs',
      watch: 'Surveiller les {count} variables',
      unwatch: 'Ne plus surveiller les {count} variables',
      watchShort: 'Surveiller',
      unwatchShort: 'Ne plus surveiller ({count})',
      filter: "Filtrer l'aperçu",
      filters: {
        all: 'Toutes',
        change: 'À modifier',
        unchanged: 'Inchangées',
        skipped: 'Ignorées',
        written: 'Écrites',
        error: 'Erreurs'
      },
      current: 'Valeur actuelle',
      next: 'Nouvelle valeur',
      status: 'Résultat',
      skipped: 'Ignorée (type)',
      written: 'Écrite',
      unchanged: 'Inchangée',
      inverted: 'inversée',
      empty: "Aucune variable ne correspond à l'expression.",
      loadFirst: "Lisez la table des variables de l'instance pour sélectionner des variables.",
      shown: '{count} sur {total} affichées',
      more: 'Afficher {count} de plus',
      instances: {
        label: 'Écrire aussi sur les autres instances sous tension ({count})',
        hint: "Les variables sont désignées par leur nom sur chaque instance sous tension, de tous les PC connectés ; Inverser et Ajouter partent de la valeur de chaque instance. L'aperçu montre les valeurs de {instance}.",
        none: 'Aucune autre instance sous tension.',
        ready:
          '{count} variables seront modifiées sur {instances} instances sous tension. Les valeurs actuelles sont lues avant l’écriture : la modification peut être annulée.',
        armed: 'Cliquez de nouveau pour écrire {count} variables sur {instances} instances (Échap pour renoncer).',
        written: 'Écrite sur {count} instances',
        failed: 'Échec sur {count} des {total} instances',
        failure: '{instances} : {message}'
      }
    },
    tree: {
      more: 'Afficher plus ({count} restants)',
      array: 'tableau · {count} éléments',
      count: '{count} variables',
      pick: 'Choisir',
      pickHint: "Sélectionner ce nœud dans l'expression régulière"
    },
    regex: {
      help: 'Aide',
      toggle: "Aide à l'écriture de l'expression",
      modes: {
        cheatsheet: 'Aide-mémoire',
        wildcards: 'Jokers',
        browse: 'Parcourir'
      },
      syntax: 'Syntaxe (cliquer pour ajouter)',
      examples: 'Exemples (cliquer pour utiliser)',
      insert: "Ajouter à la fin de l'expression",
      use: 'Utiliser',
      tokens: {
        start: 'début du nom',
        end: 'fin du nom',
        any: "n'importe quel caractère",
        dot: 'un point (séparateur de membres)',
        anything: "n'importe quel texte",
        digits: 'un nombre',
        range: 'un chiffre de 0 à 9',
        group: 'groupe capturé, repris par $1, $2…',
        named: 'groupe nommé, repris par $<n>',
        or: "l'un ou l'autre",
        index: "indice d'un tableau, ex. [3]",
        not: 'sauf si suivi de…'
      },
      samples: {
        motors: 'Vitesse de chaque moteur (numéro en $1)',
        startStop: 'Tous les membres Start et Stop',
        block: 'Toutes les variables du bloc DB_Valves',
        elements: 'Les éléments de tableaux',
        except: 'Tout sauf les variables de réserve (Spare)'
      },
      cheatsheetHint:
        "Sans ^ ni $, l'expression peut correspondre à n'importe quelle partie du nom. Échappez . [ ] ( ) avec \\ pour les chercher tels quels.",
      wildcard: 'Motif à jokers',
      wildcardHint: "* remplace n'importe quel texte, ? un caractère ; chacun devient un groupe ($1, $2…).",
      converted: 'Expression :',
      generalize: 'Remplacer les nombres par (\\d+) (toutes les occurrences sœurs)',
      browseHint:
        "« Choisir » sur un bloc, une structure ou un tableau sélectionne tout ce qu'il contient ; sur une variable, la variable seule (ou ses sœurs numérotées).",
      browseEmpty: "Lisez d'abord la table des variables."
    },
    presets: {
      choose: 'Préréglages…',
      none: 'Aucun préréglage',
      name: 'Nom du préréglage',
      save: 'Enregistrer',
      saveHint: "Enregistre l'expression, le type, l'opération et la valeur (remplace un préréglage du même nom)",
      delete: 'Supprimer le préréglage'
    },
    undo: {
      last: 'Dernière modification : {operation} sur {count} variables de {instance} à {time}',
      lastMany: 'Dernière modification : {operation} sur {count} variables de {instances} instances à {time}',
      action: 'Annuler',
      confirm: 'Confirmer l’annulation ?',
      done: '{count} variables ont repris leur valeur précédente.'
    },
    watches: {
      pollEvery: 'Lire toutes les',
      instance: 'Instance',
      variable: 'Variable',
      none: "Aucune variable surveillée. Ajoutez-en depuis les variables d'une instance.",
      hint: 'Les variables surveillées sont publiées comme points pour le simulateur (flux) et les courbes ; elles sont conservées au redémarrage de Sulfur.'
    },
    runtimeErrors: {
      IsEmpty: "Aucun programme chargé : chargez d'abord un projet depuis TIA Portal dans l'instance",
      NotUpToDate: "La table des variables n'est pas à jour",
      DoesNotExist: "Cette variable n'existe pas dans la table des variables",
      IndexOutOfRange: "Adresse en dehors de la mémoire de l'instance",
      TypeMismatch: 'Le type ne correspond pas à la variable',
      SignalTypeMismatch: 'Le type ne correspond pas à la variable',
      LicenseNotFound: 'Aucune licence S7-PLCSIM Advanced trouvée',
      NoLicenseAvailable: 'Aucune licence S7-PLCSIM Advanced disponible',
      WarningTrialModeActive: "Mode d'essai actif (pas de licence)",
      RuntimeNotAvailable: 'Runtime Manager indisponible : démarrez S7-PLCSIM Advanced',
      InstanceNotRunning: "L'instance n'est pas sous tension",
      NotRunning: "L'instance n'est pas sous tension",
      InvalidOperatingState: "Opération impossible dans l'état actuel de l'instance",
      AlreadyExists: 'Une instance de ce nom existe déjà',
      LimitReached: "Nombre maximal d'instances atteint",
      NotAllowed: 'Opération non autorisée',
      AccessDenied: 'Accès refusé',
      Timeout: "L'opération ne s'est pas terminée à temps",
      InterfaceRemoved: "L'instance n'existe plus",
      WrongArgument: 'Argument invalide',
      ApiNotInitialized: 'API non initialisée',
      StoragePathAlreadyInUse: 'Le dossier de stockage est déjà utilisé par une autre instance',
      AnotherVariantOfPlcsimRunning: 'Une autre variante de PLCSIM est en cours d’exécution',
      NotSupported: 'Non pris en charge par cette instance',
      ConnectionError: 'pas de Runtime Manager joignable à cette adresse et ce port'
    },
    errors: {
      nothingToUndo: 'Aucune modification groupée à annuler',
      windowsOnly: "S7-PLCSIM Advanced n'est disponible que sous Windows",
      apiNotFound:
        'API Simulation Runtime introuvable dans {path} : installez S7-PLCSIM Advanced, ou indiquez le dossier qui contient ses DLL (Siemens.Simatic.Simulation.Runtime.Api.x64.dll)',
      missingHost: "Indiquez l'adresse IP ou le nom du PC distant",
      invalidPort: 'Port invalide : {value}',
      unknownHost: 'PC distant introuvable : {host}',
      remoteConnect:
        "Connexion au Runtime Manager de {target} impossible : {message}. Vérifiez que son port est ouvert dans le panneau de contrôle de PLCSIM Advanced et que le pare-feu l'autorise.",
      remoteLost: 'Connexion au Runtime Manager de {target} perdue',
      pathNotFound: 'Chemin introuvable : {path}',
      startTimeout: "L'API n'a pas répondu en 60 s",
      apiLoad: "Échec du chargement de l'API : {message}",
      spawn: 'Impossible de lancer Windows PowerShell : {message}',
      bridgeExited: "La liaison avec l'API s'est arrêtée (code {code}) : {detail}",
      notConnected: "Non connecté à l'API",
      callTimeout: "Pas de réponse de l'API à « {method} » après {timeout} ms",
      unknownInstance: 'Instance inconnue : {name}',
      instanceOff: "L'instance {name} est hors tension",
      emptyName: "Indiquez un nom pour l'instance",
      duplicateName: 'Une instance nommée {name} existe déjà',
      unknownOperation: 'Opération inconnue : {operation}',
      invalidIp: '{field} invalide : {value}',
      noInstance: 'Choisissez une instance',
      emptyTag: 'Indiquez le nom de la variable',
      areaOnly: '{address} : seules les entrées (I), sorties (Q) et mémentos (M) sont accessibles par adresse',
      minPoll: 'Intervalle minimal : 100 ms',
      unknownWatch: 'Variable surveillée inconnue',
      invalidRegex: 'Expression régulière invalide : {message}',
      boolOnly: 'Seules les variables booléennes peuvent être inversées',
      numericOnly: 'Seules les variables numériques peuvent être incrémentées'
    }
  }
}
