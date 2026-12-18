// Contenuto del QR: un link al sito, così si apre anche con la fotocamera del telefono.

export function joinUrl(origin, rideId, token) {
  return `${origin}/#/join/${rideId}/${token}`;
}

/** Estrae rideId e token da un link letto dal QR; null se non è un QR di Passaggi. */
export function parseJoinUrl(text) {
  const m = /#\/join\/([A-Za-z0-9]+)\/([a-f0-9]{16,64})$/.exec(String(text).trim());
  return m ? { rideId: m[1], token: m[2] } : null;
}
