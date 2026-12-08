export const services = [
  { id: 'inspection', name: 'Quality inspection photos', price: 2.5, description: 'See the item that reached our warehouse before you ship it.', includes: 'Three photos and a basic visual condition check.' },
  { id: 'extra-photos', name: 'Extra photos', price: 1.5, description: 'Get closer views of the details that matter to you.', includes: 'Two additional photos of the angles you specify.' },
  { id: 'packaging', name: 'Reinforced packaging', price: 4, description: 'Add protection to fragile items for the international leg.', includes: 'Extra cushioning and a reinforced outer carton if needed.' },
  { id: 'consolidation', name: 'Parcel consolidation', price: 3, description: 'Combine eligible warehouse items in one parcel.', includes: 'One consolidated parcel with a single tracking reference.' },
  { id: 'reshoot', name: 'Photo reshoot', price: 1, description: 'Request a clearer view when an inspection image misses a detail.', includes: 'One replacement photo of the area you identify.' },
] as const;
