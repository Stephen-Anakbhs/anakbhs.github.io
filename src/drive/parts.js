// Which saved parts move together on the whole bus. Numbers are positions in my August 2022 Studio file.
export const front={
  // Swinging arm of the door-side wheel. It turns about the pin at x 4.01, y -5.30.
  arm:[210,211,212,214,215,216,230,231,232,233,407,408,409],
  near:[217,252,254,273],nearWheel:[218,245,350,351,352],
  far:[250,251,253,295],farWheel:[269,270,271,353,354],
  // Everything that slides across with the rack, up to the ball under each end.
  rack:[244,255,257,258,259,260,272,287,288,289,290,291,292,293,294,296],tie:[297]
};
export const rear={
  arm:[10,29,31,44,46,47,49,51,52,53,54,55,56,58,60,61,63,64,65,66,72,73],
  joint:[75],nearWheel:[76,77,78,79,80],farWheel:[0,1,4,6,7]
};
export const steering={servo:[275],pinion:[276,298,299],bevel:[1987]};
export const drive={motors:[19,21],motorA:[27,28],motorB:[30,32],shaft:[35,36,37]};
export const kneel={motor:[327],bodies:[263,5]};
