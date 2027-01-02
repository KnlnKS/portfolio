import type { JobFunction } from "./domain.ts";

type Rules = readonly (readonly [JobFunction, RegExp])[];

const COMPOUNDS: Rules = [
  [
    "clinical",
    /\bdevelopment asset leader\b|\bbehavio\w* (?:analyst|technician)\b|\b(?:community health|drug safety)\b|\bresearch (?:\w+ )?nurses?\b/u,
  ],
  [
    "clinical",
    /\b(?:\w*therap(?:y|ist)|veterinary|patholog(?:y|ist)|surgical|physician|nursing) assistants?\b/u,
  ],
  [
    "operations",
    /\b(?:quickflex account manager|workplace (?:&|and) community|site reliability operations analyst|business strategy (?:&|and) operations)\b/u,
  ],
  ["trades", /\b(?:engineering tech(?:nician)?s?|cnc machinists?)\b|údržbář/u],
  ["finance", /\b(?:tax|payroll|sox)(?: (?:&|and|[\w-]+)){0,2} compliance\b/u],
  [
    "operations",
    /\b(?:physical|industrial|site|facility|personnel|special) security\b/u,
  ],
  [
    "sales",
    /\bforward deployed\b|\bbusiness developers?\b|\blegal engineer\w*/u,
  ],
  [
    "finance",
    /\b(?:area collections executive|legal entity|depositary account manager|manager,? corporate development)\b/u,
  ],
  ["product", /\b(?:product managers?|agent behavior strategist)\b/u],
  [
    "design",
    /\b(?:brand|communications?|content|events?|growth|marketing)(?: (?:&|and) \w+)? design(?:ers?)?\b(?! engineer)/u,
  ],
  [
    "engineering",
    /\b(?:accessibility auditor|product development engineering|software (?:engineer\w*|developer|development)|(?:growth|events?|compliance|regulatory|privacy|ui|talent) (?:(?:software|test) )?(?:engineer\w*|developer))\b/u,
  ],
  [
    "engineering",
    /\b(?:design (?:[\w&]+ ){0,2}(?:engineer\w*|verification|architect)|design (?:for (?:test|manufactur)\w*|rules?|assurance|quality|transfer|automation|methodology)|layout design(?:ers?)?)\b/u,
  ],
  [
    "engineering",
    /\b(?:rtl|serdes|data cent(?:er|re)|asic|analog|mask|physical|pcb|r?fic|p?ic|chip|silicon|circuit|mixed[- ]signal|soc|fpga|vlsi|vehicle|cpu|memory|logic(?:al)?|board|package|cell|photonics?|opt(?:ical|omechanical)|hardware|electr(?:ical|onics)|mechanical|structur(?:al|es)|aerostructures?|propulsion|mission|marine|spaceport|cad|bim|harness|tooling|piping|plant|facility|equipment|machine|motor|manufacturing) (?:(?:digital|engineering|ip|logic) )?design(?:ers?)?\b/u,
  ],
  [
    "people",
    /\b(?:instructional|learning|curriculum|training) (?:[\w&]+ ){0,2}design(?:ers?)?\b/u,
  ],
  ["research", /\b(?:drug|chemistry|protein) design\b/u],
  [
    "engineering",
    /\b(?:(?:rf|radio|satellite|tactical|signals) communications|communications (?:systems|signals))\b/u,
  ],
  [
    "engineering",
    /\b(?:(?:security|soc|cyber\w*|threat|forensics?|incident response|infosec|comsec|vulnerab\w*) (?:[\w&]+ ){0,2}analyst|information (?:systems? )?security|product security)\b/u,
  ],
  ["operations", /\bsecurity (?:officer|guard)\b/u],
  [
    "marketing",
    /\b(?:analyst relations|keynotes (?:&|and) executive presentations)\b/u,
  ],
  [
    "engineering",
    /^(?:(?:head|vp|vice president|director|chief) (?:of )?(?:applied )?ai|(?:applied )?ai(?: platform| algorithm| tech| team)* (?:lead|intern))$/u,
  ],
];

const TOPICS: Rules = [
  [
    "legal",
    /\b(?:legal|counsel|attorney|lawyer|solicitor|paralegal|privacy|compliance|regulatory)\b/u,
  ],
  [
    "people",
    /\b(?:recruit\w*|talent (?:acqui\w*|advisor|attraction|brand|communit\w*|coordinator|development|experience|management|network|operations|partner|programs?|sourc\w*|specialist|strateg\w*)|(?:head|director|vp|vice president|manager|lead),? (?:of )?talent|sourcer|people (?:&|and|analytics?|analyst|business|experience|onboarding|operations|ops|partner|programs?|systems|team)|(?:chief|director|head|vice president|vp),? (?:of )?people|human resources|hr|hrbp|hris|benefits (?:&|and) payroll manager|total rewards|intern(?:ship)? program manager|l&d (?:program|& onboarding)|(?:employee|new[- ]hire|early careers?) onboarding)\b/u,
  ],
  [
    "finance",
    /\b(?:financ\w*\b(?! services)|account(?:ant|ing)|controller|tax|treasury|payroll|fp&a|audit\w*|investor relations|revenue recognition|accounts (?:payable|receivable)|actuar\w*|bookkeep\w*|underwrit\w*)\b/u,
  ],
  [
    "it",
    /\b(?:it|information technology|business (?:applications?|systems?|technology)|help ?desk|service desk|desktop support|sysadmin|systems? administrator|end[- ]user (?:support|computing))\b/u,
  ],
  [
    "customer",
    /\b(?:(?:customer|client) (?:success|support|experience|service|services|care|solutions|management)|support (?:engineer|specialist|agent|analyst)|technical support|complaints team|engagement advisor|implementations?|onboarding|technical account manage(?:r|ment)|csm)\b/u,
  ],
  [
    "retail",
    /\b(?:retail (?:sales|store|associate|ambassador|lead|floor|inventory|manager|supervisor|specialist|stylist|operations)|(?:store|shop|boutique|showroom) (?:manager|associate|lead|leader|director|supervisor|operations)|key ?holders?|barista|cashier)\b/u,
  ],
  [
    "sales",
    /\b(?:sales|account (?:executive|manager|management|director|development)|business development|bdr|sdr|partnerships?|partner (?:manager|development|sales|account)|alliances?|channel (?:manager|partner|sales|account)|resellers?|distributors?|solutions? (?:engineer|architect|consultant)|go[- ]to[- ]market|gtm|(?<!cost of )revenue)\b/u,
  ],
  [
    "marketing",
    /\b(?:marketing|marketers?|content|communications|comms|brand|seo|community|developer (?:relations|advocate)|devrel|copywriter|social media|events?)\b/u,
  ],
  ["design", /\b(?:designer|design|ux|ui|creative|illustrator)\b/u],
  [
    "product",
    /\b(?:product (?:manager|management|lead|owner|director|operations|analyst)|(?:head|director|vp|vice president|chief),? (?:of )?product(?! (?:engineering|quality|safety|security|support)))\b/u,
  ],
  [
    "data",
    /\b(?:(?:director|head|vp),? data (?:&|and) ai|data (?:scientist|analyst|engineer|science|full stack)|analytics|(?:bi|insights?|quantitative|reporting|statistical) analyst|business intelligence)\b/u,
  ],
  [
    "research",
    /\b(?:ar&d|research\w*|scientist|economists?|\w*biologist|\w*chemist|\w*physicist|\w*statistic(?:s|ian))\b/u,
  ],
  [
    "engineering",
    /\b(?:engineer\w*|developer|swe|sre|site reliability|dev(?:sec)?ops|architect|programmer|technical staff|firmware|cto|software|infrastructure|security|machine learning|ml)\b/u,
  ],
  [
    "clinical",
    /\b(?:nurs(?:e|es|ing)|physicians?|surgeons?|psychiatr\w*|psycholog\w*|\w*therapists?|clinic\w*|radiolog\w*|sonograph\w*|anesthes\w*|optometrist|veterinarian|chiropract\w*|audiologist|dermatolog\w*|neurologist|paramedic|language pathologist)\b/u,
  ],
  [
    "clinical",
    /\b(?:lactation|social workers?|(?:genetic|mental health|addiction|licensed) counsel+ors?|doulas?|midwi\w+|caregiver|care (?:coordinator|navigator|manager)|health coach(?:es)?|behavioral health|(?:advanced practice|medical) provider|medical (?:affairs|scribe|science liaison))\b/u,
  ],
  [
    "clinical",
    /\b(?:pharmac(?:ist|y)|dentist|dental|hygienist|dietitian|nutritionist|medical (?:assistant|director)|phlebotom\w*|(?:rn|lpn|lvn|cna|np|fnp|pmhnp|lcsw|lmft|lpc|bcba|rbt)s?)\b/u,
  ],
  ["engineering", /\b(?:qa|quality assurance|sdet)\b/u],
  [
    "trades",
    /\b(?:technicians?|machinists?|welders?|welding|cnc|electricians?|plumbers?|hvac|carpenters?|mechanics?|millwrights?|boilermakers?|ironworkers?|pipefitters?|linem[ae]n|fabricators?|assemblers?)\b/u,
  ],
  [
    "trades",
    /\b(?:construction|superintendent|foreman|warehouse|forklift|material handler|pickers?|packers?|(?:truck|delivery|safety|shuttle|bus|van|cdl|class [abc]) drivers?|couriers?)\b/u,
  ],
  [
    "trades",
    /\b(?:inspectors?|quality control|custodian|janitor\w*|maintenance)\b/u,
  ],
  [
    "operations",
    /\b(?:operations|ops|supply chain|logistics|chief of staff|strategy|procurement|(?:administrative|executive|office|personal|virtual) assistants?|executive business partner|office manager|facilities|manufactur\w*|project manager)\b/u,
  ],
];

const LAST_RESORTS: Rules = [
  [
    "engineering",
    /\b(?:(?:tech|technical) lead|full[- ]?stack|release manage(?:r|ment)|(?:java|python|golang|android|ios|kotlin|php)|hardware|cyber\w*|(?:structural|systems|thermofluids) analyst)\b/u,
  ],
  [
    "customer",
    /\b(?:professional services|engagement manager|deployment (?:strategist|lead|manager))\b/u,
  ],
  ["sales", /\b(?:renewals?|deals? desk|proposals?)\b/u],
  [
    "retail",
    /\b(?:merchandis\w*|chefs?(?!(?:\(fe\)|\.fe)? d(?:es?\b|['’]))|cooks?|culinary|dishwasher|kitchen|piercer|floor (?:lead|supervisor)|caf[eé]s?|stores?|showrooms?|(?:cash|closet|grocery) assistant)\b/u,
  ],
  [
    "design",
    /\b(?:artists?|animators?|photographer|video(?:grapher| editor| producer))\b/u,
  ],
  [
    "marketing",
    /\b(?:public relations|media (?:buyer|planner)|producer|editor|journalist)\b/u,
  ],
  [
    "legal",
    /\b(?:(?:government|public) affairs|policy|kyc|aml|grc|law(?! (?:enforcement|firms?|school)))\b/u,
  ],
  ["product", /\btechnical writer\b/u],
  [
    "finance",
    /\b(?:billing|credit|collections (?:agent|analyst|associate|manager|representative|specialist)|commissions?|invest(?:ing|ments?)|pricing|trad(?:er|ing))\b/u,
  ],
  ["people", /\b(?:compensation|(?<!full )benefits)\b/u],
  [
    "operations",
    /\b(?:sourcing|buyer|plann(?:er|ing)|commodity|inventory|fulfillment|logistician|supply|workplace|real estate|general manager|safety|ehs|risk|fraud|claims|adjuster|project management|business analyst)\b/u,
  ],
  ["clinical", /\b(?:medical|patient|physiotherap\w*|ultrasound)\b/u],
];

const WITHOUT_A_DEPARTMENT: Rules = [
  [
    "research",
    /\b(?:(?:sensory|olfactory|descriptive) (?:evaluator )?panelist|scent tester)\b/u,
  ],
  ["engineering", /\binteractive coding\b/u],
  ["clinical", /\bexpert: healthcare\b/u],
  ["operations", /\borganized play\b/u],
  ["design", /技术美术/u],
  ["sales", /销售运营/u],
  [
    "sales",
    /\b(?:(?:therapeutic|rare disease|oncology|prevention|field activation) specialist|(?:loan|mortgage) (?:officer|originator|broker)s?|(?:solutions?|value|domain) consult(?:ing|ants?)|solutions architects)\b/u,
  ],
  [
    "clinical",
    /psy(?:ch|[ck])olog|psykiat|psiquiat|sköterska|läkar|allmänspecialist|(?:gynek|endokrin|neur)olog\b|enfermer|infirmi|krankenpfleg|pflegefach|verpleeg|médic[oa]\b|médecin/u,
  ],
  [
    "clinical",
    /\b(?:prn|cardiolog\w*|hospice|social work|peer (?:support|recovery|counselor)|health aide|crisis (?:helpline|counselor|clinician)|histolog\w*|cytolog\w*|x-ray tech\w*|rad tech|msl|molecular technologist|specimen|advanced? practice|(?:advanced|mental health) provider|primary care|prescrib\w+|science liaison|pa?ediatrician|hospitalist|histotech\w*|pathologist|oncologist|urolog\w*|gastroenterolog\w*|case manager)\b/u,
  ],
  ["engineering", /\b(?:red team|incidents?|dfir|mdr|threat|vulnerability)\b/u],
  [
    "operations",
    /\b(?:operators?|(?:test|uas|uav|drone) pilots?|flight attendant|mission control|shipping|shippers?|receiving|receiver|dockworker|sanitation|porter)\b|produktionsmitarbeiter/u,
  ],
  [
    "trades",
    /\b(?:handym[ae]n|install(?:ers?|ations?)|helpers?|labou?rers?|foreperson|groomers?|movers?|drivers?|sealer|fitter|bender|laminator|cabling|assembly)\b|elektroniker|mechatroniker|monteur/u,
  ],
  [
    "retail",
    /\b(?:stylists?|jewelers?|shoppers?|coffee|food services?|bartender)\b/u,
  ],
  [
    "legal",
    /\b(?:contracts|contract (?:management|(?:performance )?manager|specialist|administrator|analyst|negotiator)|court reporter|juriste?|patents?|fincrime|money laundering|government relations|licensing|corporate governance|mlros?|prudential regulation)\b|컴플라이언스|변호사/u,
  ],
  [
    "people",
    /\b(?:people|labou?r relations|employee (?:relations?|experience|engagement|recognition|mobility|programs)|learning (?:(?:and|&) development|business partner)|workforce development|global mobility|internal mobility|candidate experience|rewards manager|early careers (?:lead|manager)|organi[sz]ational development|employer branding|executive search|rh)\b/u,
  ],
  [
    "finance",
    /\b(?:corporate development|m&a|capital (?:markets|solutions)|lending|loans?|mortgage|wealth|(?:area |lending )?collections? (?:manager|executive|intern)|rcm|escrow|teller|finops|costing|stock plan|reconciliation|accounts receivables|financial services|treasurer|statutory|assurance (?:senior )?(?:associate|intern)|valuations?)\b|contab|comptab|buchhalt|steuer|経理|회계/u,
  ],
  [
    "research",
    /\b(?:\w*biology|bioengineer|chemistry|pharmacology|toxicology|genomics?|immunology|translational|post-?doc\w*|theorist|geologist|(?<!mission )formulation|materials science|computational sciences|epidemiolog\w*|(?:soybean|maize|plant) breeder)\b/u,
  ],
  ["clinical", /\bmedicine\b/u],
  [
    "engineering",
    /\b(?:avionics|electrical|mechanical|mechatronics|thermal|embedded|rf|asic|fpga|pcb|analog|photonics|silicon|signal integrity|sign-?off|drafter|cad|simulation|robotics|automation|spacecraft|power systems|vehicles?|propulsion|structur(?:al|es)|fluids?|gn&?c|flight (?:test|controls?|dynamics|guidance|termination|support)|comsec|electronics|aerostructures|aerodynamics?|aeromechanical|flight sciences|metrology|dft|cpu|industrial controls)\b/u,
  ],
  [
    "engineering",
    /\b(?:(?<!value )architects|(?:system|chip|technical|enterprise|quantum) architecture|configuration management|failure analysis|noc|(?:system|ground) test|compiler|middleware|back-?end|front-?end|hpc|databases?|dba|data cent(?:er|re)|test (?:specialist|lead|manager)|integration (?:&|and) test|technology officer|eng|scrum master|perception|tooling|technical (?:project|program) lead|mts|fae)\b/u,
  ],
  [
    "engineering",
    /développeu|entwickler|desarrollador|desenvolvedor|ingenier|engenheir|ing[eé]nieur|ingenjör|工程师|エンジニア|개발/u,
  ],
  [
    "it",
    /\b(?:(?:salesforce|network|cloud|systems?|platform|crm|sap|applications?|dc) (?:[\w&]+ ){0,2}admin(?:istrator)?|servicedesk)\b/u,
  ],
  ["design", /\b(?:art|animation|3d modeler)\b/u],
  [
    "data",
    /\b(?:(?:head|vp|director) of data|data (?:lead|intern|analysis|quality|governance)|statistical programming)\b/u,
  ],
  ["product", /\b(?:(?:agent|ai) pm|(?<!t[eé]cnico de )producto)\b|产品/u],
  [
    "sales",
    /\b(?:appointment setter|territory|regional (?:business )?(?:director|manager|vp|vice president)|area (?:vice president|vp)|rvp|country (?:manager|lead|director)|market manager|client (?:partner|executive|director|advisor)|(?:key|major|named|strategic|national) accounts?|accounts? (?:exec(?:utive)?|partner|handler|technical strategist|strategist|representative|specialist)|(?:enterprise|business) development representative|bdrs|sdrs|lead generation|fde)\b/u,
  ],
  [
    "sales",
    /\b(?:pre-?sales|enablement|rfps?|capture|bid manager|channel|commercial(?! fit)|solutions? (?:lead|specialist|architecture|director|executive|expert)|relationship manager|partner (?:success|business|associate|specialist|executive|lead)|kam|ae|publisher development|insurance advis[eo]r|market access|field (?:access|reimbursement)|revops|outcomes (?:manager|leads?|associate)|broker)\b/u,
  ],
  [
    "sales",
    /\bvend(?:as|edor)|\bventas?\b|vertrieb|\bcomercial\b|\bexecutiv[oa](?:\(a\))? de contas\b|\bejecutiv[oa] (?:\w+ )?de cuentas?\b|영업|営業/u,
  ],
  [
    "marketing",
    /\b(?:demand gen\w*|paid (?:media|social|search|acquisition)|media|crm|social|influencer|affiliates? manager|(?<!employee )lifecycle(?! management)|campaigns?|editorial|storyteller|user acquisition|ua manager|pr (?:manager|intern)|website|livestream)\b/u,
  ],
  [
    "customer",
    /\b(?:customer|(?<!mission )success|cx|support|(?:service|solutions?|technical|partner) delivery|delivery manager|member (?:services?|advocate)|consultants?|consulting|engagement lead|concierge)\b|kundenservice|atendimento|atención a/u,
  ],
  ["trades", /t[eé]cnico|technicien|techniker/u],
  [
    "operations",
    /\b(?:production|quality|qc|materials?|coordinat(?:or|ion)|supervisor|schedul(?:er|ing)|fleet|travel|category|suppliers?|vendor|purchasing|customs|document control|(?:area|site|project|projects) (?:manager|lead|leader|director)|program administrator|estimator|commissioning|dispatch\w*|property manager)\b/u,
  ],
  [
    "operations",
    /\b(?:front desk|receptionist|administrat(?:ive|or|ion)|office (?:administrator|associate)|(?:special|strategic) (?:projects?|initiatives)|founder['’]?s['’]? (?:office|associate)|office of the ceo|ceo office|chief operating officer|operational excellence|process|asset manage(?:r|ment)|change management|export|distribution|facility|control tower|workforce (?:management|planning|analyst)|fulfilment|last mile|pmo|bizops|s&op|eh&s|annotat\w+)\b|운영|물류/u,
  ],
  ["engineering", /\bnetworking\b/u],
  ["people", /\bhcm\b/u],
  [
    "clinical",
    /\b(?:pharmacovigilance|adult day|x-?ray|cardiac|health cent(?:er|re)|therapy (?:lead|manager))\b|fysioterapeut|臨床/u,
  ],
  [
    "finance",
    /\b(?:drg|(?:inpatient|outpatient|medical|risk) cod(?:er|ing)|general ledger|intercompany|ap ?[/&] ?ar|ar follow-?up|ap & expenses|consolidation|internal controls|private equity|hedge fund|portfolio (?:analyst|manager|management|performance)|post-close|venture (?:fellow(?:ship)?|partner)|transactions?|payments?|collections officer|mergers|trust officer|equity plan|order-to-cash)\b|財務|재무|정산/u,
  ],
  [
    "legal",
    /\b(?:subcontracts?|(?:external|governmental|regulatory) affairs|congressional|ballot initiatives|immigration)\b|法務|政策|ガバナンス/u,
  ],
  [
    "research",
    /\b(?:(?:pharmaceutical|clinical) development|drug (?:product|substance)|preclinical|(?:early|drug|lead) discovery|synthesis|radiochemistry|genetic(?:s|ist)|assay|molecules?|biologics|cmc|msat|characterization|bio\w*(?:analytical|informatics|analysis)|biodata|study director|tissue culture|(?<!decision )sciences?|heor|(?:health|healthcare) economics|lab(?:oratory|oratories|s)? (?:manager|director|assistant|associate|supervisor))\b/u,
  ],
  [
    "engineering",
    /\b(?:sde|mle|\w*engine+r|r&d|applied (?:ai|science)|ciso|intrusion|falcon complete|ndt|systems? integrat\w+|(?:ams|design|formal|hardware) verification|validation|layout|fea|cfd|radar|payloads?|sensors?|opti(?:cs|cal)|turbomachinery|composites|thrusters?|plasma|photonics?|quantum|substrate|yield|fab|wet etch|full chip|inference|(?:foundation|generative) models?|vapt|pen(?:etration)? test\w*|info-?sec|app-?sec|reliability|autonomy|autonomous|physics|weld|transmission|interconnection|technical (?:director|leader)|technology (?:lead|director)|(?:cloud|data) platform|development team|network (?:lead|management|specialist)|cloud)\b/u,
  ],
  [
    "data",
    /\b(?:data (?:acquisition|collection|enrichment|innovation|integration|intelligence|management|manager|pipelines?|validation)|decision science|(?:business|market|consumer) (?:insights?|intelligence|behavior)|insights)\b/u,
  ],
  [
    "customer",
    /\b(?:(?:client|patient|borrower|healthcare|enterprise) (?:advoca\w*|delivery|engagement|experience|relations)|call cent(?:er|re)|contact cent(?:er|re)|(?:technical|managed|field|client|account) services?|services delivery|deploy(?:ment|ments|ed)|(?:value|adoption) (?:advisor|manager|management)|relation client|engagement (?:associate|director|manager)|(?:member|partner|payment) experience|care guide)\b|servizio clienti|implementierung|カスタマー/u,
  ],
  [
    "sales",
    /\b(?:telesales|televendas|cuentas|contas|bd|sellers?|deal (?:lead|manager)|strategic relationships?|relationship management|solutions? advis\w*|market (?:associate|expansion)|(?:enterprise|critical|field) accounts|outbound|setter|admissions|enrollment|outreach|account (?:expansion|manger|rep)|industry advisor|franchising)\b|プリセールス|ソリューションコンサルタント/u,
  ],
  [
    "marketing",
    /\b(?:sem|search engine|creators?|e-?commerce|\w*writer|competitive intelligence|publications?|filmmaker|\w*journalism|evangelist|direct to consumer)\b|マーケティング/u,
  ],
  [
    "people",
    /\b(?:training (?:lead|manager|specialist|team)|corporate learning|(?:director|head) of learning|l&d|diversity|hiring|hrm|ta (?:business )?partner)\b/u,
  ],
  ["retail", /\b(?:grocery|district manager|apparel|jewell?ery|franchise)\b/u],
  [
    "trades",
    /\b(?:toolmaker|repair|high voltage|composite|tool install)\b|assembleur/u,
  ],
  [
    "operations",
    /\b(?:mission (?:lead|manager|success)|freight|trucking|drayage|ocean|transport(?:ation)?|motorista|fc (?:associate|management)|clean(?:er|ing)|leasing|lettings|property|mail services|order management|investigat\w*|intelligence analyst|cluster manager|lean|business excellence|operation(?:al)?|hospitality|general affairs|asset|processor|site selection|gsoc|(?:plant|factory) (?:director|manager)|hse|environmental|sustainability|si&op|(?:pre)?construct\w*|critical facilit\w*)\b|倉儲|総務|총무/u,
  ],
  [
    "clinical",
    /\b(?:rehab|therapy|nutrition services?|dietary|\w+odontist|infection prev\w*|unit secretary|hims (?:clerk|tech)|surgical tech|speech pathology|case management|infusion)\b/u,
  ],
  [
    "finance",
    /\b(?:funds?|depositary|custody|middle office|transfer agency|(?:private|real) assets|aeoi|fatca|taxation|fiscal|gst|debt collector|(?:profee|surgery) coder|coding (?:manager|specialist)|ar (?:manager|specialist)|appraisal|title (?:order|review)|closing disclosure|cost control|record to report|f&a)\b/u,
  ],
  [
    "legal",
    /\b(?:(?:corporate|company) secretar(?:y|ial)|litigation|governança)\b/u,
  ],
  [
    "retail",
    /\b(?:style guide|tailor|esth?etician|expo|wellness (?:representative|ambassador)|soap maker|guest (?:services?|sales ?associate))\b/u,
  ],
  [
    "sales",
    /\b(?:biz ?dev|business (?:advisor|head)|relationship officer|client acquisition|parcerias)\b|セールス|事業開発/u,
  ],
  ["product", /プロダクトマネージャー/u],
  ["it", /\b(?:workday|itsm|sap)\b|社内se/u],
  ["customer", /experiência do cliente|導入コンサルタント|サポート/u],
  ["marketing", /\bde branding\b/u],
  ["people", /\b(?:leadership|career) development\b|\bgente e gest|労務/u],
  [
    "engineering",
    /\bcpi\b|\b(?:chargée?|directeur|directrice) (?:ou (?:chargée?|directeur|directrice) )?(?:de projets?|technique)\b|dessinat(?:eur|rice)|concept(?:eur|rice)|\b(?:drafting|mixed-signal|gis|(?:architectural|project) technologist|reinforcement learning|edge ai|test tech)\b/u,
  ],
  [
    "trades",
    /surveillante?s? de (?:chantier|travaux)|inspect(?:eur|rice)|montagefacharbeiter|\b(?:fueler|panel builder)\b/u,
  ],
  [
    "operations",
    /\b(?:authenticator team|business lead|packing|water spider|storekeeper|spare parts|(?:branch|station|center|practice) manager|branch head|project controls|permit|(?:economic|land|solar) development|data entry|transportes?)\b|経営企画/u,
  ],
];

const BARE_WORDS: Rules = [
  ["engineering", /\btechnical program(?:me)? manage(?:rs?|ment)\b|\btpms?\b/u],
  ["product", /\bproduct\b/u],
  ["data", /\bdata\b(?! (?:annotation|cent(?:er|re)|entry))/u],
  ["marketing", /\bgrowth\b/u],
  ["people", /\btalent\b/u],
  ["operations", /\b(?:assistant|program(?:me)? manage(?:rs?|ment))\b/u],
];

const TEACHES =
  /\b(?:coach|teacher|tutor|instructor|educator|trainer|mentor|faculty)\b/u;

const TITLE_RULES = [...COMPOUNDS, ...TOPICS];
const GROUP_RULES = [...TITLE_RULES, ...LAST_RESORTS];

const DESIGN_AMONG_OTHERS = /(?:[,&/+]|\band) ?design\b/u;

const STAFF_SPECIALTY =
  /\btechnical staff\s*[,(:|–—-]\s*(?:[\w-]+ ){0,3}(?:designer|(?:product|brand|ux|ui|web) design|product manager)\b/u;

const HEAD = /\s*[,(|]\s*|\s+[-–—]\s+/u;
const SHIFT_LEADERSHIP =
  /\bshift[ -]?(?:(?:team|group)[ -])?(?:manager|lead(?:er)?|supervisor|director|captain|coordinator)s?\b/u;

const LONG_FORMS: Readonly<Record<string, string>> = {
  acct: "account",
  mgmt: "management",
  mgr: "manager",
};
const DEPLOYED_SPECIALIST =
  /\bforward[ -]deployed (?:engineer\s*[-–—,:|]\s*)?(?=software engineer|data scientists?\b|(?:(?:product|ux|ui) )?designers?\b)/u;
const SHORTENED = /\b(?:acct|mgmt|mgr)\b/gu;
const longForm = (short: string) => LONG_FORMS[short] ?? short;

export const leadPhrase = (title: string) => title.split(HEAD)[0] ?? "";

export const classifyFunction = (
  title: string,
  ...groups: readonly string[]
) => {
  const lower = title
    .toLowerCase()
    .replace(DEPLOYED_SPECIALIST, "")
    .replaceAll(SHORTENED, longForm);
  if (SHIFT_LEADERSHIP.test(lower)) {
    return "retail";
  }
  const lead = STAFF_SPECIALTY.test(lower) ? lower : leadPhrase(lower);
  const teams = groups.map((group) =>
    group.toLowerCase().replace(DESIGN_AMONG_OTHERS, "")
  );
  if (
    /^(?:sales associate|team member)\b/u.test(lower) &&
    teams.some((group) => /^retail\b/u.test(group))
  ) {
    return "retail";
  }
  const inTeams = (rules: Rules) => teams.map((team) => [team, rules] as const);
  const readings: readonly (readonly [string, Rules])[] = [
    [lead, TITLE_RULES],
    [lower, TITLE_RULES],
    [lower, LAST_RESORTS],
    ...inTeams(GROUP_RULES),
    ...(TEACHES.test(lower)
      ? []
      : ([
          [lead, WITHOUT_A_DEPARTMENT],
          [lower, WITHOUT_A_DEPARTMENT],
        ] as const)),
    ...inTeams(BARE_WORDS),
    [lower, BARE_WORDS],
    ...inTeams(WITHOUT_A_DEPARTMENT),
  ];
  for (const [text, rules] of readings) {
    const rule = rules.find(([, pattern]) => pattern.test(text));
    if (rule) {
      return rule[0];
    }
  }
  return null;
};
