import React from 'react';
import Navbar from '../components/Navbar';
import LusionMotion from '../components/LusionMotion';
import Hero from '../components/Hero';
import IntroSection from '../components/IntroSection';
import FeaturesSection from '../components/FeaturesSection';
import DestinationsSection from '../components/DestinationsSection';
import PackagesSection from '../components/PackagesSection';
import CustomTripSection from '../components/CustomTripSection';
import ItinerarySection from '../components/ItinerarySection';
import BookingsSection from '../components/BookingsSection';
import AstronautSection from '../components/AstronautSection';
import Footer from '../components/Footer';

export default function Home() {
  return (
    <div className="travel-yatra-app">
      <LusionMotion />
      <Navbar />
      <main id="top">
        <Hero />
        <IntroSection />
        <FeaturesSection />
        <DestinationsSection />
        <PackagesSection />
        <CustomTripSection />
        <ItinerarySection />
        <BookingsSection />
        <AstronautSection />
      </main>
      <Footer />
    </div>
  );
}
