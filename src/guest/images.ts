// Every image of the guest screen except the seal, which comes from the content file. The client
// entry imports this module, so the client build emits each image under a content-hashed name; the
// server page imports it too and gets the same names for its HTML.
import card from './assets/ai/card.webp';
import blackberry from './assets/bosch/blackberry.webp';
import cherries from './assets/bosch/cherries.webp';
import elephant from './assets/bosch/elephant.webp';
import frame from './assets/bosch/frame.webp';
import garden from './assets/bosch/garden-blue.webp';
import giraffe from './assets/bosch/giraffe.webp';
import goldfinch from './assets/bosch/goldfinch.webp';
import hoopoe from './assets/bosch/hoopoe.webp';
import kingfisher from './assets/bosch/kingfisher.webp';
import liner from './assets/bosch/liner.webp';
import orbRabbits from './assets/bosch/orb-rabbits.webp';
import owl from './assets/bosch/owl.webp';
import strawberry from './assets/bosch/strawberry.webp';
import triptychClosed from './assets/bosch/triptych-closed.webp';
import unicorn from './assets/bosch/unicorn.webp';
import venue from './assets/bosch/venue.webp';
import wingLeft from './assets/bosch/wing-left.webp';
import wingRight from './assets/bosch/wing-right.webp';
import envFlap from './assets/env-flap.webp';
import envFlapBack from './assets/env-flap-back.webp';
import envPocket from './assets/env-pocket.webp';
import paperCard from './assets/paper-card.jpg';

export const images = {
  blackberry,
  card,
  cherries,
  elephant,
  envFlap,
  envFlapBack,
  envPocket,
  frame,
  garden,
  giraffe,
  goldfinch,
  hoopoe,
  kingfisher,
  liner,
  orbRabbits,
  owl,
  paperCard,
  strawberry,
  triptychClosed,
  unicorn,
  venue,
  wingLeft,
  wingRight,
};
