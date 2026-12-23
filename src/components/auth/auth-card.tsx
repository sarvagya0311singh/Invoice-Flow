import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";

export function AuthCard(props: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <Card className="w-full max-w-sm">
      <CardContent className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold">{props.title}</h1>
          {props.description && (
            <p className="text-sm text-muted-foreground">{props.description}</p>
          )}
        </div>
        {props.children}
      </CardContent>
    </Card>
  );
}
