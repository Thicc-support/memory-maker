export type ExamplePage = {
  text: string;
  image: string;
  type: "story" | "action" | "front-matter" | "end";
  caption?: string;
  frontMatterKind?: "title" | "dedication" | "belongs";
  scene: string;
};

export type ExampleBook = {
  slug: string;
  title: string;
  about: string;
  occasion: string;
  theme: string;
  style: string;
  age: string;
  pageCount: number;
  summary: string;
  featured: boolean;
  occasions: string[];
  recipientName: string;
  subject: string;
  bookLength: string;
  dedication: string;
  placeholderArt: boolean;
  pages: ExamplePage[];
};

function art(slug: string, index: number): string {
  return `/examples/${slug}/page-${String(index).padStart(2, "0")}.jpg`;
}

function book(input: Omit<ExampleBook, "pageCount" | "placeholderArt" | "pages"> & { beats: Array<{ text: string; scene: string; action?: string }> }): ExampleBook {
  const pages: ExamplePage[] = [
    { type: "front-matter", frontMatterKind: "title", text: input.title, image: art(input.slug, 1), scene: "title-page" },
    { type: "front-matter", frontMatterKind: "dedication", text: input.dedication, image: "", scene: "dedication" },
    { type: "front-matter", frontMatterKind: "belongs", text: `This book belongs to ${input.recipientName}.`, image: "", scene: "belongs" },
  ];
  input.beats.forEach((beat) => {
    pages.push({ type: "story", text: beat.text, image: art(input.slug, pages.length + 1), scene: beat.scene });
    if (beat.action) {
      pages.push({ type: "action", text: beat.action, caption: beat.action, image: art(input.slug, pages.length + 1), scene: `${beat.scene}-action` });
    }
  });
  pages.push({ type: "end", text: "The End", image: "", scene: "end" });
  return { ...input, pageCount: pages.length, placeholderArt: false, pages };
}

export const EXAMPLE_BOOKS: ExampleBook[] = [
  book({
    slug: "my-mom-the-hero",
    title: "My Mom, the Hero",
    about: "Mom, a nurse who works the night shift",
    occasion: "A parent's care",
    theme: "Career Story",
    style: "animated-movie",
    age: "4-7 years",
    summary: "Mom's night shift is careful, brave work, and coming home for breakfast is its own kind of hero story for the child who reads it.",
    featured: true,
    occasions: ["mothers-day", "birthday"],
    recipientName: "June",
    subject: "Mom",
    bookLength: "24 pages",
    dedication: "For June, so you can read about Mom.",
    beats: [
      { text: "While the streetlights were still on, Mom tied her shoes and hung a soft red cape over her scrubs. June asked if heroes really wore capes.", scene: "cape-on" },
      { text: "Mom smiled. 'This cape is for courage,' she said. 'The real work is listening, washing hands, and staying calm.'", scene: "cape-talk" },
      { text: "At the hospital, Mom checked the board of names and waved to the night team.", scene: "hospital-board" },
      { text: "She brought water, fixed blankets, and sat with a patient who felt scared.", scene: "patient-care", action: "You're safe." },
      { text: "A monitor beeped. Mom called the team, kept her voice steady, and helped until the room felt calm again.", scene: "monitor", action: "We've got this!" },
      { text: "On her break she looked at a photo of June and warmed her hands around a cup of tea.", scene: "break-tea" },
      { text: "She showed a new nurse how to read a chart and how to speak softly in the hall.", scene: "teach-nurse" },
      { text: "Near dawn the windows turned pale gold. Mom finished her notes and hung up her badge.", scene: "dawn-window", action: "Almost morning!" },
      { text: "At home June was waiting in pajamas. The cape came off, and the hug came next.", scene: "home-hug", action: "Best day ever!" },
      { text: "Mom said helping people is careful work, not magic, and that rest matters too.", scene: "careful-work" },
      { text: "They ate toast while the neighborhood woke up. June decided heroes can also be moms.", scene: "breakfast" },
      { text: "That evening the cape waited by the door, ready for the next night of quiet courage.", scene: "cape-ready" },
      { text: "June fell asleep knowing Mom would come home, just as she promised.", scene: "june-sleeps" },
      { text: "In the morning June drew Mom in her cape, standing tall beside the hospital doors.", scene: "june-draws" },
      { text: "June hung the drawing on the fridge, right beside Mom's work badge.", scene: "fridge-drawing" },
      { text: "My mom is a hero, and her bravest cape is kindness.", scene: "closing" },
    ],
  }),
  book({
    slug: "grandpas-garden-stories",
    title: "Grandpa's Garden Stories",
    about: "Grandpa, told through a life in the garden",
    occasion: "A family legacy",
    theme: "Family Heritage",
    style: "classic-watercolor",
    age: "7+ years",
    summary: "Grandpa's life story grows from a tin of saved seeds to the garden where he still saves the best stories for the last tomato.",
    featured: true,
    occasions: ["grandparents", "fathers-day"],
    recipientName: "Eli",
    subject: "Grandpa",
    bookLength: "24 pages",
    dedication: "For Eli, so you can read about Grandpa.",
    beats: [
      { text: "Grandpa kept a tin of seeds on the kitchen shelf. When he was a boy, that tin held the start of every summer.", scene: "seed-tin" },
      { text: "He learned to read the weather for rain and to wait, because a garden does not hurry.", scene: "read-weather" },
      { text: "As a young man he planted beans beside the river and shared the first harvest with neighbors.", scene: "river-beans", action: "Look at that!" },
      { text: "He met Grandma June at a county fair. They split a peach and talked until the lanterns dimmed.", scene: "county-fair" },
      { text: "They built raised beds behind a small house. Grandpa painted the gate green, and Grandma planted mint by the step.", scene: "green-gate" },
      { text: "When Eli's parent was little, Grandpa saved the crooked carrots and called them the funny ones.", scene: "funny-carrots", action: "So silly!" },
      { text: "Now Eli walks the rows and asks, 'What happened next?' Grandpa always has another true story.", scene: "garden-walk" },
      { text: "One rainy afternoon they opened the seed tin. Grandpa named every packet and every year.", scene: "seed-stories" },
      { text: "Grandpa showed that a life story is not only big days. It is also ordinary mornings with dirt on your hands.", scene: "ordinary-morning" },
      { text: "They filled a basket for the neighbors. A tomato rolled away, and Grandpa laughed as they chased it.", scene: "tomato-chase", action: "Got it!" },
      { text: "At dusk Grandpa's voice grew soft. The river, the fair, and the green gate all fit inside one quiet garden.", scene: "garden-dusk" },
      { text: "Grandpa told the stories gently, the way he hoped they would be remembered.", scene: "promise" },
      { text: "The seed tin stayed on the shelf, ready for the next spring.", scene: "tin-ready" },
      { text: "Grandpa wrote one garden story in a notebook, with a tomato drawn in the corner.", scene: "notebook" },
      { text: "The next Saturday they checked the beans together and saved the best story for the walk home.", scene: "saturday" },
      { text: "Grandpa tucked the notebook beside the seed tin, ready for the next story.", scene: "notebook-shelf" },
      { text: "Grandpa's life grew slowly and kindly, one garden row at a time.", scene: "newest-row" },
    ],
  }),
  book({
    slug: "moms-and-dads-pine-lake-tradition",
    title: "Mom & Dad's Pine Lake Tradition",
    about: "Mom and Dad, who keep a yearly camping tradition at Pine Lake",
    occasion: "A family tradition",
    theme: "Travel Adventure",
    style: "hand-painted-anime",
    age: "4-7 years",
    summary: "Mom and Dad pack the car, pitch the tent under tall pines, and keep the quiet Pine Lake night as a tradition their children can read about.",
    featured: true,
    occasions: ["birthday"],
    recipientName: "Rowan",
    subject: "Mom and Dad",
    bookLength: "24 pages",
    dedication: "For Rowan, so you can read about Mom and Dad.",
    beats: [
      { text: "Before breakfast, Mom packed the car and Dad checked the tent poles. This was their Pine Lake tradition.", scene: "packed-car" },
      { text: "When the road curved, Pine Lake appeared, wide and still, with tall trees standing all around it.", scene: "lake-appears", action: "There it is!" },
      { text: "Mom and Dad pitched the tent together. Mom checked the stakes twice, and Dad set the poles.", scene: "pitch-tent" },
      { text: "Dad gathered small sticks. Mom stacked them carefully, the way she had every summer.", scene: "gather-sticks" },
      { text: "At the shore, Dad skipped a stone and counted two hops before it disappeared.", scene: "skip-stone", action: "Two!" },
      { text: "A sudden rain tapped the tent. Mom and Dad played cards and waited for the clouds to open.", scene: "rain-cards" },
      { text: "After the rain, the lake shone like glass. A heron stood still in the shallows.", scene: "heron" },
      { text: "At dusk Mom and Dad built a small fire and toasted bread on sticks. The stars came out one by one.", scene: "campfire" },
      { text: "Mom said the best night was the one they were sharing, the same way they had said it for years.", scene: "best-night" },
      { text: "In the morning mist, the pines looked taller. Dad packed the map in a dry pocket.", scene: "morning-mist" },
      { text: "The drive home felt shorter. Mom hummed the lake song all the way back.", scene: "drive-home" },
      { text: "At home they hung the map on the fridge, with a green circle around the lake.", scene: "map-fridge" },
      { text: "Whenever someone said 'remember Pine Lake,' Mom and Dad smiled at once.", scene: "remember-lake" },
      { text: "Dad kept one smooth lake stone on the windowsill, a small piece of the quiet night.", scene: "lake-stone" },
      { text: "On the next rainy evening Mom told the tent story again, and the rain sounded like the lake.", scene: "retell" },
      { text: "The pines, the fire, and the still water stayed bright in the story Mom and Dad kept.", scene: "memory" },
      { text: "Mom and Dad promised to pack the tent again when the pines called them back.", scene: "promise-return" },
      { text: "The night was over, and Mom and Dad's tradition was just beginning.", scene: "story-begins" },
    ],
  }),
  book({
    slug: "uncle-rays-taco-truck",
    title: "Uncle Ray's Taco Truck",
    about: "Uncle Ray and his food truck dream",
    occasion: "A family dream",
    theme: "Big Achievement",
    style: "crayon-pencil",
    age: "4-7 years",
    summary: "Uncle Ray saves, paints, and cooks until his taco truck dream rolls onto the street, warm and ready to share.",
    featured: true,
    occasions: ["birthday"],
    recipientName: "Nina",
    subject: "Uncle Ray",
    bookLength: "24 pages",
    dedication: "For Nina, so you can read about Uncle Ray.",
    beats: [
      { text: "Uncle Ray kept a notebook of taco ideas on the kitchen counter. Every page smelled a little like lime.", scene: "notebook" },
      { text: "He practiced salsa after work, tasting, stirring, and tasting again.", scene: "practice-salsa" },
      { text: "One Saturday he found an old truck with a faded blue door and said, 'This can be ours.'", scene: "find-truck", action: "This is it!" },
      { text: "Uncle Ray sanded the door, painted it sunshine yellow, and drew a smiling taco on the side.", scene: "paint-truck" },
      { text: "He learned the city rules, bought a grill, and stacked napkins in neat towers.", scene: "prep-truck" },
      { text: "On opening morning the grill hissed and the first tortilla puffed up warm.", scene: "first-order", action: "Order up!" },
      { text: "Neighbors lined up. Uncle Ray remembered names, extra cilantro, and who liked salsa mild.", scene: "neighbors" },
      { text: "A lunch rush came all at once. Uncle Ray stayed calm and kept the line moving.", scene: "lunch-rush", action: "Best day ever!" },
      { text: "When the rush ended, he wiped the counter and saved the last taco for the walk home.", scene: "last-taco" },
      { text: "That evening he wrote the day's sales in the notebook, under a drawing of the yellow truck.", scene: "count-day" },
      { text: "Rainy days meant soup and a shorter line. Uncle Ray still opened the window and waved.", scene: "rain-day" },
      { text: "He added a new salsa, bright and a little spicy, and named it after the street.", scene: "new-salsa" },
      { text: "The truck became a neighborhood stop, and Uncle Ray became the person who fed the block.", scene: "neighborhood" },
      { text: "At closing time he locked the yellow door and smiled at the painted taco.", scene: "closing-truck" },
      { text: "Uncle Ray's dream had wheels, a grill, and a line of happy customers.", scene: "dream-wheels" },
      { text: "Uncle Ray wiped the counter one last time and waved to the street.", scene: "wave-street" },
      { text: "The taco truck was open, and Uncle Ray's story was ready to share.", scene: "story-share" },
    ],
  }),
  book({
    slug: "my-dad-the-firefighter",
    title: "My Dad, the Firefighter",
    about: "Dad, a firefighter",
    occasion: "A parent's work",
    theme: "Career Story",
    style: "comic-book-hero",
    age: "4-7 years",
    summary: "Dad trains, answers the station bell, and comes home to tell how careful courage keeps a neighborhood safe.",
    featured: false,
    occasions: ["fathers-day", "birthday"],
    recipientName: "Sam",
    subject: "Dad",
    bookLength: "24 pages",
    dedication: "For Sam, so you can read about Dad.",
    beats: [
      { text: "Before sunrise, Dad checked his boots, helmet, and radio. The station day was about to begin.", scene: "station-prep" },
      { text: "At the firehouse he washed the truck, coiled the hose, and made sure every tool was ready.", scene: "ready-truck" },
      { text: "Dad practiced climbing the ladder with steady hands and a calm voice.", scene: "ladder-practice", action: "Steady!" },
      { text: "The station bell rang. Dad pulled on his coat and climbed into the truck.", scene: "bell-rings", action: "Here we go!" },
      { text: "On the street he helped a neighbor, checked the smoke alarm, and made sure everyone was safe.", scene: "help-neighbor" },
      { text: "Back at the station, Dad wrote the call notes and drank water with the crew.", scene: "call-notes" },
      { text: "He taught a new firefighter how to fold a hose and how to speak kindly on a hard day.", scene: "teach-crew" },
      { text: "When the shift ended, Dad hung up his helmet and drove home through quiet streets.", scene: "drive-home" },
      { text: "At the door he took off his boots and opened his arms.", scene: "home-hug", action: "Best day ever!" },
      { text: "Dad said firefighting is careful work: practice, teamwork, and looking out for people.", scene: "careful-work" },
      { text: "He showed how a smoke alarm chirps, and why grown-ups check the batteries.", scene: "smoke-alarm" },
      { text: "That evening the helmet waited by the door, ready for the next station day.", scene: "helmet-ready" },
      { text: "Dad told one station story, then rested, because heroes need sleep too.", scene: "rest" },
      { text: "The next morning he packed his bag again, proud of the work he did.", scene: "next-shift" },
      { text: "The neighborhood felt safer because Dad and his crew were ready.", scene: "neighborhood-safe" },
      { text: "Dad checked the truck once more, ready for whatever the next bell asked of him.", scene: "ready-again" },
      { text: "My dad is a firefighter, and his bravest tool is care.", scene: "closing" },
    ],
  }),
];

export const OCCASIONS = [
  { slug: "fathers-day", title: "Father's Day books", blurb: "A book starring Dad, so the children who love him can read about his work, adventures, and everyday courage." },
  { slug: "mothers-day", title: "Mother's Day books", blurb: "A book starring Mom, so the children who love her can read about her care, work, and love." },
  { slug: "birthday", title: "Birthday books", blurb: "A birthday keepsake starring a grown-up in the family, written for the children who will read it." },
  { slug: "new-baby", title: "New baby books", blurb: "A gentle book starring the grown-ups welcoming a new baby, for the children in the family to read." },
  { slug: "grandparents", title: "Grandparent books", blurb: "Save a grandparent's life story in a book the grandchildren can read." },
] as const;

export function getExampleBook(slug: string): ExampleBook | undefined {
  return EXAMPLE_BOOKS.find((book) => book.slug === slug);
}

export function examplesForOccasion(slug: string): ExampleBook[] {
  return EXAMPLE_BOOKS.filter((book) => book.occasions.includes(slug));
}
