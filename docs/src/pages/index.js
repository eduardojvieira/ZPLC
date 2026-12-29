import Layout from '@theme/Layout';
import Hero from '../components/LandingPage/Hero';
import Inside from '../components/LandingPage/Inside';
import Languages from '../components/LandingPage/Languages';
import Machines from '../components/LandingPage/Machines';
import Steps from '../components/LandingPage/Steps';
import { useTexts } from '../texts';

export default function Home() {
  const { home } = useTexts();
  return (
    <Layout title={home.metaTitle} description={home.metaDescription}>
      <Languages />
      <main className="zplc-page">
        <Hero />
        <Steps />
        <Machines />
        <Inside />
      </main>
    </Layout>
  );
}
