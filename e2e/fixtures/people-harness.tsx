import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { PayrollWorkspace } from "../../src/features/people/PayrollPage";
import { PeopleWorkspace } from "../../src/features/people/PeopleDashboard";
export function mountPeople(view: string) {
  document.getElementById("root")!.style.display = "none";
  const host = document.createElement("main");
  host.style.padding = "16px";
  document.body.append(host);
  const component = view === "payroll" ? PayrollWorkspace : PeopleWorkspace;
  ReactDOM.createRoot(host).render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: {
            queries: { retry: false },
            mutations: { retry: false },
          },
        })
      }
    >
      <MemoryRouter>
        {React.createElement(component, {
          org: "synthetic-org",
          user: "synthetic-user",
          editable: true,
        })}
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
