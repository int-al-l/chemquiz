export interface Block {id: string; title: string; intro: string; cards: string[]}
export interface Course {title: string; blocks: Block[]}
export interface CourseCard {id: string; name: string; description: string; images: string[]; deck: string}
export interface Reading {seen: string[]; block: string | null; current: string | null; guided: number}
export interface CourseData extends Reading {
  name: string; edit: boolean; revision: number; cards: CourseCard[];
  live: Course | null; draft: Course | null;
}
