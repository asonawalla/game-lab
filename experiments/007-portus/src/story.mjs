// Fictional voices, historical setting. Each conversation has a short
// archaeological note and a source in the journal after the delivery.
export const people = [
  ['Felix', 'Barge captain'],
  ['Livia', 'Oil merchant'],
  ['Primus', 'Dock clerk'],
  ['Tertia', 'Baker'],
]

export const sources = [
  ['Archaeology · Rome’s Imperial Port', 'https://archaeology.org/issues/online/collection/rome-portus-rise-of-empire/'],
  ['Navigare il Territorio · The port system of Rome', 'https://www.navigareilterritorio.it/en/the-port-system-of-rome/'],
  ['Archaeology · Trash Talk', 'https://archaeology.org/issues/online/features/trash-talk/'],
  ['Baelo Claudia Archaeological Ensemble · The secrets of garum', 'https://artsandculture.google.com/story/the-roman-city-of-baelo-claudia-and-the-secrets-of-garum-conjunto-arqueologico-de-baelo-claudia/LwUxxcpUu1p3kw?hl=en-US'],
  ['King’s College London · Material from the Fossa Traiana', 'https://aofm-os.kdl.kcl.ac.uk/explore/monuments/340/'],
  ['MIT · A Market Economy in the Early Roman Empire', 'https://economics.mit.edu/sites/default/files/2022-08/A%20Market%20Economy%20in%20the%20Early%20Roman%20Empire.pdf'],
]

export const days = [
  {
    title: 'Bread for Rome', speaker: 0,
    line: 'See that ship with the red sail? She’s too big for the bends of the Tiber. Here at Portus, we move her cargo onto barges. A team on the riverbank tows us up to Rome.',
    note: 'Rome lay inland. Canals linked the seaport of Portus to the Tiber, so a cargo could travel from a distant province to the capital almost entirely by water.',
    source: 0,
  },
  {
    title: 'Oil from Spain', speaker: 1,
    line: 'Easy with that round jar! It’s an amphora from Baetica, in southern Spain. See the painted numbers? One tells you what the jar weighs empty. Another tells you the weight of the oil.',
    note: 'Some oil jars even carried the merchant’s name. Archaeologists use these painted records, called tituli picti, to follow trade across the empire.',
    source: 2,
    quiz: {
      prompt: 'A new crew needs directions to Rome. Which river should they follow?',
      options: ['The Nile', 'The Tiber', 'The Po'], answer: 1,
      why: 'The Tiber carried goods inland from Portus to Rome.',
    },
  },
  {
    title: 'The Nile Harvest', speaker: 3,
    line: 'My flour has seen more of the world than I have. This wheat grew beside the Nile. Egypt and North Africa send us grain for our bread and for the porridge my father still swears by.',
    note: 'The city outgrew the harvests of Italy. Ships carrying grain from Egypt and the Roman provinces of North Africa helped keep its mills turning.',
    source: 0,
  },
  {
    title: 'The Salt Trade', speaker: 2,
    line: 'I could smell that shipment before I saw the ship. At Baelo Claudia in Hispania, they salt fish in big vats. They also ferment fish with salt to make a sauce called garum.',
    note: 'Archaeologists have excavated fish-processing workshops along the southern coast of Spain. Workers packed preserved fish and sauces in pottery jars for the sea journey.',
    source: 3,
    quiz: {
      type: 'map',
      prompt: 'Livia needs more oil from Baetica. Where on this map should her buyer go?',
      options: ['Spain', 'Greece', 'Egypt'], answer: 0,
      why: 'Baetica was in southern Spain. Its olive oil reached Rome in enormous quantities.',
    },
  },
  {
    title: 'Stone by Sea', speaker: 0,
    line: 'Mind your toes. That block is bound for a stonecutter in Rome. They stack imported marble alongside Trajan’s canal here at Portus, then we carry it upriver.',
    note: 'Archaeologists found large numbers of marble blocks in the Fossa Traiana, a canal beside the port. The discoveries help locate a loading point for stone destined for Rome.',
    source: 4,
  },
  {
    title: 'The Grain Stores', speaker: 3,
    line: 'The sea can keep the grain fleet waiting for days. That’s when I’m glad of our horrea. Those warehouses at Portus can hold enough grain to last for months.',
    note: 'Storage was as important as shipping. Warehouses at Portus let merchants and officials keep grain in reserve between arrivals.',
    source: 0,
    quiz: {
      type: 'goods',
      prompt: 'A cook is making garum. Which cargo should go into the vat with the salt?',
      options: ['Grain', 'Olives', 'Fish'], answer: 2,
      why: 'Garum was a sauce made by fermenting fish with salt.',
    },
  },
  {
    title: 'Six Quays', speaker: 2,
    line: 'I used to lose my place counting ships in the old harbor. Emperor Trajan gave us a new basin with six straight sides. Now I can tell a captain exactly which quay to use.',
    note: 'Trajan’s hexagonal basin added sheltered berths. Its straight sides gave crews long stretches of quay for unloading. The outline survives as a lake near Rome’s airport.',
    source: 0,
  },
  {
    title: 'The Beacon', speaker: 0,
    line: 'See the fire above the harbor mouth? That lighthouse stands on an artificial island. Emperor Claudius started the first great harbor here, long before Trajan added his six-sided basin.',
    note: 'The lighthouse stood between two piers. Claudius began the port in the first century AD, and Nero inaugurated it in AD 64.',
    source: 1,
    quiz: {
      type: 'signs',
      prompt: 'Rain is coming! Which sign points the grain crew to the warehouses?',
      options: ['Thermae', 'Horrea', 'Forum'], answer: 1,
      why: 'Horrea were warehouses. Some stored grain for future deliveries.',
    },
  },
  {
    title: 'A Hill of Jars', speaker: 1,
    line: 'People ask where the oil goes. Nobody asks where the jars go! At the river docks in Rome they pile up broken amphorae. We’re building a hill one jar at a time.',
    note: 'That hill is Monte Testaccio in Rome. Millions of discarded jars, many from southern Spain, left a remarkable record of the city’s appetite for olive oil.',
    source: 2,
  },
  {
    title: 'The Last Barge', speaker: 3,
    line: 'Here’s the first loaf from your grain. Take it! Some citizens in Rome receive a free share of grain from the state. The emperor gets the credit, but you and I know who brought it here.',
    note: 'Only some Romans qualified for free grain. Tax grain from the provinces, private trade, dock labor and river transport all helped supply the capital.',
    source: 5,
    quiz: {
      type: 'basins',
      prompt: 'The harbor master needs a plan of Trajan’s basin. Which drawing belongs in his records?',
      options: ['A hexagon', 'A circle', 'A square'], answer: 0,
      why: 'Trajan’s basin had six straight sides, with long quays for ships.',
    },
  },
]

export const ports = [
  {
    name:'Gades', x:114, y:249, labelX:16, labelY:28, symbol:1,
    path:'M114 249 Q115 270 163 260 Q210 254 246 209 T365 184 Q441 219 463 166 L485 118',
    text:'Gades, now Cádiz in Spain, traded in olive oil, salted fish and garum. Ships bound for the Mediterranean passed through the Strait of Gibraltar.',
  },
  {
    name:'Carthage', x:446, y:242, labelX:42, labelY:79, symbol:0,
    path:'M446 242 Q454 179 485 118',
    text:'Near modern Tunis, Carthage shipped grain and oil from Roman North Africa. Its position put central Italy just across the sea.',
  },
  {
    name:'Alexandria', x:838, y:383, labelX:81, labelY:46, symbol:0,
    path:'M838 383 Q791 323 664 304 Q560 254 516 295 Q469 302 471 220 Q447 170 485 118',
    text:'From farms along the Nile, grain traveled to Alexandria in Egypt. There, crews transferred it to seagoing ships for the long voyage west.',
  },
]
