import { Link } from 'react-router-dom';
import { ShieldCheck, Truck, Sparkles, ArrowRight } from 'lucide-react';
import ProductImage from '../components/ProductImage';
import {
  FREE_SHIPPING_THRESHOLD_INR,
  STANDARD_SHIPPING_FEE_INR,
  formatInr,
} from '../services/productService';

const STUDIO_IMAGE = '/src/assets/images/about_curation_studio_1795412832791.jpg';

export default function About() {
  return (
    <>
      <div className="page-header">
        <div className="container">
          <nav className="breadcrumb" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <span aria-hidden="true">/</span>
            <span>About Us</span>
          </nav>
          <h1 className="page-title">About TARZOSPHERE AI</h1>
          <p className="page-subtitle">
            Built around straightforward curation, transparent pricing, and dependable service.
          </p>
        </div>
      </div>

      <section className="section">
        <div className="container">
          <div className="about-split">
            <div>
              <span className="section-kicker">Our Story</span>
              <h2 className="section-title">
                Making online shopping calmer, clearer, and genuinely reliable.
              </h2>
              <p className="pdp-description" style={{ marginTop: '16px' }}>
                TARZOSPHERE AI was created with a simple premise: buying everyday essentials online
                should not require navigating cluttered pages or unpredictable pricing. Every item
                in our catalog is vetted for material quality, practical design, and fair value.
              </p>
              <p className="pdp-description">
                Whether you are upgrading workspace hardware, selecting a lasting piece of jewelry,
                or refreshing seasonal wardrobe layers, our storefront gives you clear ratings,
                instant category filtering, and effortless cart persistence across sessions.
              </p>
              <Link to="/products" className="btn btn-primary">
                <span>Explore the Catalog</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>

            <div className="about-media">
              <ProductImage
                src={STUDIO_IMAGE}
                alt="TARZOSPHERE AI quality inspection and packaging team working at an oak studio table"
              />
            </div>
          </div>
        </div>
      </section>

      <section className="section section-subtle">
        <div className="container">
          <div className="section-header">
            <div>
              <span className="section-kicker">Why Shop With Us</span>
              <h2 className="section-title">Designed around customer trust</h2>
            </div>
          </div>

          <div className="values-grid">
            <article className="value-card">
              <div className="value-icon">
                <Sparkles size={20} aria-hidden="true" />
              </div>
              <h3 className="value-title">Thoughtful Curation</h3>
              <p className="value-text">
                We focus on reliable electronics, enduring jewelry, and versatile clothing rather
                than overwhelming aisles of duplicate listings.
              </p>
            </article>

            <article className="value-card">
              <div className="value-icon">
                <Truck size={20} aria-hidden="true" />
              </div>
              <h3 className="value-title">Predictable Delivery</h3>
              <p className="value-text">
                Orders over {formatInr(FREE_SHIPPING_THRESHOLD_INR)} qualify automatically for free
                standard shipping, with a flat {formatInr(STANDARD_SHIPPING_FEE_INR)} fee on
                smaller orders.
              </p>
            </article>

            <article className="value-card">
              <div className="value-icon">
                <ShieldCheck size={20} aria-hidden="true" />
              </div>
              <h3 className="value-title">30-Day Guarantee</h3>
              <p className="value-text">
                Every order includes a straightforward 30-day return window and responsive support
                from our dedicated care specialists.
              </p>
            </article>
          </div>
        </div>
      </section>
    </>
  );
}
