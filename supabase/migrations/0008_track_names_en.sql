        -- Названия трасс на английском.
        update public.tracks t set name = v.name
          from (values
          ('albert-park','Albert Park'),
          ('hermanos-rodriguez','Autódromo Hermanos Rodríguez'),
          ('monza','Monza'),
          ('mount-panorama','Mount Panorama (Bathurst)'),
          ('buddh','Buddh International Circuit'),
          ('gilles-villeneuve','Circuit Gilles Villeneuve'),
          ('daytona-road','Daytona Road Course'),
          ('fuji','Fuji Speedway'),
          ('hockenheim','Hockenheimring'),
          ('las-vegas-strip','Las Vegas Strip Circuit'),
          ('le-mans','Circuit de la Sarthe (Le Mans)'),
          ('paul-ricard','Circuit Paul Ricard'),
          ('portland','Portland International Raceway'),
          ('interlagos','Interlagos'),
          ('silverstone','Silverstone'),
          ('spa','Spa-Francorchamps'),
          ('st-petersburg','St. Petersburg Street Circuit'),
          ('surfers-paradise','Surfers Paradise Street Circuit'),
          ('valencia-street','Valencia Street Circuit'),
          ('watkins-glen','Watkins Glen'),
          ('zandvoort','Zandvoort'),
          ('charlotte','Charlotte Motor Speedway'),
          ('daytona-oval','Daytona International Speedway'),
          ('five-flags','Five Flags Speedway'),
          ('indianapolis','Indianapolis Motor Speedway'),
          ('kentucky','Kentucky Speedway'),
          ('las-vegas-oval','Las Vegas Motor Speedway'),
          ('milwaukee','Milwaukee Mile')
          ) v(slug, name)
         where t.slug = v.slug;
