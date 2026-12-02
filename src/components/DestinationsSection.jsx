import React from 'react';
import { Link } from 'react-router-dom';
import './DestinationsSection.css';

const PLACES = [
  {
    id: 'iceland',
    tags: '01 • THE NORTH • AURORA • VOLCANIC',
    title: 'Iceland',
    sub: 'Wild landscapes ↗',
    img: 'https://images.unsplash.com/photo-1531366936337-7c912a4589a7?auto=format&fit=crop&w=1000&q=80',
    alt: 'Iceland northern lights and rugged mountains',
  },
  {
    id: 'japan',
    tags: '02 • EAST ASIA • CULTURE • DESIGN',
    title: 'Japan',
    sub: 'Tradition meets tomorrow ↗',
    img: 'https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&fit=crop&w=1000&q=80',
    alt: 'Kyoto Japan historic pagoda',
  },
  {
    id: 'switzerland',
    tags: '03 • EUROPE • ALPINE • SCENIC RAIL',
    title: 'Switzerland',
    sub: 'Open alpine horizons ↗',
    img: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?auto=format&fit=crop&w=1000&q=80',
    alt: 'Swiss Alps peaks at sunrise',
  },
  {
    id: 'amalfi',
    tags: '04 • MEDITERRANEAN • CLIFFSIDE • COAST',
    title: 'Amalfi Coast',
    sub: 'Sunlit sea terraces ↗',
    img: 'https://images.unsplash.com/photo-1516483638261-f4dbaf036963?auto=format&fit=crop&w=1000&q=80',
    alt: 'Amalfi Coast dramatic cliffside villages',
  },
  {
    id: 'maldives',
    tags: '05 • INDIAN OCEAN • ATOLLS • PRIVATE',
    title: 'Maldives',
    sub: 'Overwater stillness ↗',
    img: 'https://images.unsplash.com/photo-1514282401047-d79a71a590e8?auto=format&fit=crop&w=1000&q=80',
    alt: 'Maldives turquoise lagoon and villas',
  },
  {
    id: 'santorini',
    tags: '06 • AEGEAN • CALDERA • ARCHITECTURE',
    title: 'Santorini',
    sub: 'Whitewashed twilight ↗',
    img: 'https://images.unsplash.com/photo-1533105079780-92b9be482077?auto=format&fit=crop&w=1000&q=80',
    alt: 'Santorini caldera overlooking the Aegean Sea',
  },
];

export default function DestinationsSection() {
  return (
    <section className="destinations ty-places shell" id="destinations">
      <div className="section-head">
        <div>
          <div className="section-kicker">GO WHERE YOU FEEL MOST ALIVE</div>
          <h2>
            Places with a
            <br />
            <em>pull of their own.</em>
          </h2>
        </div>
        <Link className="text-link" to="/packages">All destinations →</Link>
      </div>

      <div className="ty-place-grid">
        {PLACES.map((place) => (
          <Link key={place.id} className="ty-place-card" to="/packages">
            <div className="ty-place-media">
              <img src={place.img} alt={place.alt} decoding="async" loading="eager" />
            </div>
            <div className="ty-place-meta">
              <div className="ty-place-tags">{place.tags}</div>
              <div className="ty-place-head">
                <h3>{place.title}</h3>
                <span className="ty-place-sub">{place.sub}</span>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
