# Module PLCSim Advanced (Windows)

[Documentation](../README.md) · [Tous les modules](../README.md#modules) · [English](../../en/modules/plcsim.md) · **Français**

Pilote les automates virtuels S7-1500 de **S7-PLCSIM Advanced** par son API Simulation Runtime
(assembly .NET `Siemens.Simatic.Simulation.Runtime.Api`), chargée par Windows PowerShell 5.1 dans un
processus d'arrière-plan : aucun module natif à compiler. Le dossier de l'API est détecté
automatiquement (version la plus récente dans
`C:\Program Files (x86)\Common Files\Siemens\PLCSIMADV\API\<version>`) ou indiqué dans le module.

- Connexion à l'API (éventuellement au démarrage de Sulfur) : version de l'API, disponibilité du
  Runtime Manager, mode réseau (Softbus ou TCP/IP).
- **Plusieurs Runtime Managers à la fois** : celui de ce PC et ceux de PC distants (adresse IP ou nom,
  port ouvert dans le panneau de contrôle de PLCSIM Advanced, 50000 par défaut), chacun connecté,
  déconnecté et relancé au démarrage indépendamment. Les instances de tous apparaissent ensemble ;
  celles d'un PC distant sont désignées par « PC/nom » (« PC:port/nom » hors port par défaut). La
  perte d'une connexion est signalée sans couper les autres.
- **Sans PLCSIM Advanced installé** : le module demande le dossier qui contient les DLL de l'API
  (copiées depuis un PC où il est installé). L'API est une bibliothèque Windows native (C++/CLI) :
  elle ne peut pas être chargée sous Linux ni macOS, où le module reste indisponible.
- **Instances** : création (type de CPU), mise sous / hors tension, RUN / STOP, effacement général,
  suppression, adresse IP de chaque interface. Le programme se charge depuis TIA Portal.
- **Variables** : table des variables du programme chargé, en liste filtrée ou en **arborescence**
  (blocs de données, structures, tableaux et tableaux de structures développés, 1024 éléments au plus
  par tableau), ou adresses des entrées, sorties et mémentos ; **surveillance** de plusieurs
  instances, écriture depuis la liste et publication comme points : un flux du simulateur peut piloter
  les entrées de l'automate virtuel pour simuler le procédé. Les variables surveillées sont conservées
  au redémarrage. La table lue est partagée par les onglets Variables et Bulk (oubliée à la mise hors
  tension de l'instance).
- **Bulk** (modifications groupées) : les variables dont le nom correspond à une **expression
  régulière** (filtre par type, casse) reçoivent une valeur, qui peut reprendre les groupes capturés
  (`$1`, `$<nom>`), sont inversées (booléens) ou incrémentées (numériques), en une requête, après
  confirmation (Échap pour renoncer). Aperçu des valeurs actuelles et nouvelles, correspondance
  surlignée, filtres (à modifier, inchangées, ignorées, écrites, erreurs).
  - **Annulation** de la dernière modification groupée (valeurs lues juste avant l'écriture).
  - **Toutes les instances** (option) : les variables, désignées par leur nom, sont aussi écrites sur
    toutes les autres instances sous tension de tous les PC connectés ; Inverser et Ajouter partent de
    la valeur de chaque instance. Résultat détaillé par instance ; l'annulation les couvre toutes.
  - **Préréglages** : expression, type, opération et valeur enregistrés sous un nom.
  - **CSV** : export « Name;DataType;Value » des variables choisies, import de couples variable /
    valeur (séparateur ; , ou tabulation, en-tête facultatif) à écrire.
  - **Aide à l'écriture des expressions** : aide-mémoire et exemples cliquables, motif à jokers
    (`Motor_*.Speed`) converti, choix d'un bloc, d'une structure, d'un tableau ou d'une variable dans
    l'arborescence (nombres généralisés en `(\d+)` au besoin).
- Test sur l'API réelle : `SULFUR_PLCSIM_LIVE=1 npm test` (crée, met sous tension puis supprime une
  instance de test).
