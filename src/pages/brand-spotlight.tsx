"use client";

import { Link } from "react-router-dom";
import { Megaphone, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FeatureGate } from "@/components/subscription/feature-gate";

export default function BrandSpotlightPage() {
  return (
    <FeatureGate
      feature="brand_spotlight"
      title="Ahbee Brand Spotlight"
      description="Ahbee Brand Spotlight advertising opportunities are a Business Pro feature ($15/month). Upgrade to unlock brand spotlight placements."
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Ahbee Brand Spotlight</h1>
          <p className="text-muted-foreground">
            Advertising opportunities for Business Pro members
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Megaphone className="h-5 w-5 text-orange-500" />
              Brand Spotlight advertising opportunities
            </CardTitle>
            <CardDescription>
              Business Pro includes access to Ahbee Brand Spotlight advertising opportunities.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              As a Business Pro member you are eligible for Ahbee Brand Spotlight advertising
              opportunities. Spotlight placements are arranged directly with the Ahbee Agency team —
              reach out to discuss current availability for your brand.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <a href="https://ahbeeagency.com" target="_blank" rel="noopener noreferrer">
                  <Sparkles className="mr-2 h-4 w-4" />
                  Contact Ahbee Agency
                </a>
              </Button>
              <Button variant="outline" asChild>
                <Link to="/pricing">Review Business Pro benefits</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </FeatureGate>
  );
}
