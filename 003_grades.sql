-- Grades d'exemple, sans permission : à configurer depuis l'espace direction.
insert into roles(name,level) values('Directeur général',80),('Directeur',70),('Avocat associé',60),('Avocat',50),('Juriste',40),('Assistant juridique',30),('Secrétaire',20) on conflict(name) do nothing;
