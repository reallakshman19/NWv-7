import React, { useState } from 'react';

// The source's own small picture. It is only decoration, so it loads when it is
// near the screen and disappears if it cannot be shown.
export default function CardPicture({ src }) {
  const [failed, setFailed] = useState('');
  if (!src || failed === src || !/^https:\/\//.test(src)) return null;
  return <img className="ua-card-picture" src={src} alt="" width="72" height="72" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(src)} />;
}
