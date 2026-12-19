import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata={title:"Liga da Galera",description:"Monte sua equipe, negocie jogadores e dispute a liga."};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="pt-BR"><body>{children}</body></html>}
