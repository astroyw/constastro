import unittest
from app.identities import catalog


def horse(key, name, year, sire=None, dam=None, source='uy-studbook'):
    return dict(id=key, name=name, birth_year=year, sex='M', sire_id=sire,
                dam_id=dam, source_id=source, country='URU', source_url='')


class CatalogTests(unittest.TestCase):
    def test_equibase_alias_and_child_share_pedigree(self):
        sire = horse('s','Candy Stripes',1982)
        full = horse('a','INVASOR (ARG)',2002,'s')
        partial = horse('b','Invasor (ARG)',None,'s',source='us-equibase')
        partial['sex']='U'
        child = horse('c','Descendiente',2010,'b')
        for records in ([full,partial,child,sire], [sire,child,partial,full]):
            rows, aliases = catalog(records,set())
            self.assertEqual(aliases,{'b':'a'})
            self.assertEqual(next(x for x in rows if x['id']=='c')['sire_id'],'a')
            self.assertEqual(child['sire_id'],'b')

    def test_different_years_parents_or_racing_identities_remain_distinct(self):
        rows=[horse('s','Sire',1982),horse('p','Other',1983),
              horse('a','Foal',2002,'s'),horse('b','Foal',2002,'p',source='ar-studbook'),
              horse('c','Foal',2001,'s'),horse('d','Foal',2001,'s',source='ar-studbook')]
        self.assertEqual(catalog(rows,{'c','d'})[1],{})

    def test_no_guess_for_ambiguous_partial_record(self):
        rows=[horse('s','Sire',1982),horse('a','Foal',2002,'s'),horse('b','Foal',2003,'s'),
              horse('eq','Foal',None,'s',source='us-equibase')]
        self.assertEqual(catalog(rows,set())[1],{})

    def test_new_chronological_conflict_prevents_link(self):
        rows=[horse('s','Sire',1982),horse('a','Foal',2002,'s'),
              horse('eq','Foal',None,'s',source='us-equibase'),horse('child','Child',1999,'eq')]
        self.assertEqual(catalog(rows,set())[1],{})

    def test_imported_number_requires_same_year_sex_and_other_parent(self):
        sire = horse('s','Nijinsky (CAN)',1967)
        second = horse('s2','Nijinsky II (CAN)',1967)
        mare = {**horse('m','Special',1969), 'sex':'H'}
        full = horse('a','Bound (USA)',1984,'s2','m')
        other = horse('b','Bound',1984,'s','m',source='ar-studbook')
        full.update(birth_country='USA')
        other.update(birth_country='ARG')
        records = [sire,second,mare,full,other]
        self.assertEqual(catalog(records,set())[1],{'b':'a'})
        self.assertFalse(catalog(records,{'a','b'})[1])
        second['birth_year']=1970
        self.assertFalse(catalog(records,set())[1])
        second['birth_year']=1967
        other['dam_id']=None
        self.assertFalse(catalog(records,set())[1])
