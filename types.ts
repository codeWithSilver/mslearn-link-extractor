export interface Unit {
  id: string;
  title: string;
  url: string;
}

export interface Module {
  id: string;
  url: string;
  title: string;
  units: Unit[];
}

export interface Collection {
  id: string;
  title: string;
  url: string;
  type: 'learning_path' | 'module';
  modules: Module[]; // A path has many modules; A single module scrape has 1 module in this array
}